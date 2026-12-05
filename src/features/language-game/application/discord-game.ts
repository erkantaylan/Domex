// Runs Discord games: rounds, timers and scores in memory, every game, round and guess saved through the
// ports. It never touches Discord: it calls table.tell(event) with what happened, and the controllers turn
// that into words with presentation/discord/views.
//
// Unlike the solo game, the actions here aren't one file each. They share one live thing: the running
// games, with their timers and the open round each one is waiting on. So they live together, made by
// createDiscordGames with the ports, which index.ts calls once.
import { addPoint, isRightGuess, ROUNDS_PER_GAME, scoreboard, type PickResult } from "../domain/discord-game";
import { OPTIONS_PER_ROUND, pickClips, pickOptions, type Clip } from "../domain/picking";
import { DEFAULT_SETTINGS, roundTiming, type GameSettings } from "../domain/settings";
import { settingsForNewGame } from "./game-settings";
import type { DiscordGamePorts, EasyRoundView, GameTable } from "./ports";

type RoundOutcome = "correct" | "all-picked" | "timeout" | "stopped";

type EasyRound = {
  options: string[];
  picked: Set<string>;
  winners: string[];
  // Edits to the round's message wait for each other, so a late count can't switch the buttons back on.
  edits: Promise<EasyRoundView | null>;
};

// Exists for the whole round, so a stop can always end it. Guesses count only while answersOpen is true.
type OpenRound = {
  id: number;
  language: string;
  answersOpen: boolean;
  finish: (outcome: RoundOutcome) => void;
  easy?: EasyRound;
};

type Game = {
  id: number;
  table: GameTable;
  // Read once at the start, so changes on the dashboard wait for the next game.
  settings: GameSettings;
  scores: Map<string, number>;
  round: OpenRound | null;
  stopped: boolean;
  // Ends the countdown early. Only set during a countdown.
  endCountdown: (() => void) | null;
  // Easy mode only: every language with a clip, for the wrong options.
  languages: string[];
};

// Marks the player's message as right or wrong, so they can see their guess was read.
export type ReactToGuess = (correct: boolean) => Promise<unknown>;

// Only an error's message goes in the log, never the rest of what it carries.
function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : "unknown error";
}

// Queues an edit of the round's message. A failed edit is only logged: the round goes on without it.
function editRoundMessage(easy: EasyRound, edit: (view: EasyRoundView) => Promise<unknown>) {
  easy.edits = easy.edits.then(async (view) => {
    if (view) {
      await edit(view).catch((error) => console.error(`Couldn't update the round's buttons: ${reasonOf(error)}`));
    }
    return view;
  });
  return easy.edits;
}

// Waits out the countdown, or until the game is stopped.
function countdown(game: Game, ms: number) {
  return new Promise<void>((resolve) => {
    if (game.stopped) return resolve();
    const timer = setTimeout(end, ms);
    function end() {
      clearTimeout(timer);
      game.endCountdown = null;
      resolve();
    }
    game.endCountdown = end;
  });
}

// Fire and forget: the round never waits for the reaction, and a failed one (no permission, deleted message) is only logged.
function reactTo(react: ReactToGuess, correct: boolean) {
  Promise.resolve()
    .then(() => react(correct))
    .catch((error) => console.error(`Couldn't react to a guess: ${reasonOf(error)}`));
}

export function createDiscordGames(ports: DiscordGamePorts) {
  // At most one game per server. Everything that should last is saved through ports.games.
  const activeGames = new Map<string, Game>();

  function isGameRunning(guildId: string) {
    return activeGames.has(guildId);
  }

  async function startGame(table: GameTable) {
    if (activeGames.has(table.guildId)) throw new Error("A game is already running");

    // Hold the server's place right away, so a second /game start can't slip in.
    const game: Game = {
      id: 0,
      table,
      settings: DEFAULT_SETTINGS,
      scores: new Map(),
      round: null,
      stopped: false,
      endCountdown: null,
      languages: [],
    };
    activeGames.set(table.guildId, game);

    try {
      game.settings = await settingsForNewGame(ports.settings);
      const picked = pickClips(await ports.clips.all(), ROUNDS_PER_GAME);
      if (picked.length < ROUNDS_PER_GAME) throw new Error("Not enough clips imported");
      if (table.easy) {
        if (table.easy.players.length === 0) throw new Error("No players in voice");
        game.languages = await ports.clips.languagesWithClips();
        if (game.languages.length < OPTIONS_PER_ROUND) throw new Error("Not enough languages for easy mode");
      }

      const difficulty = table.easy ? "easy" : "normal";
      game.id = await ports.games.create({ guildId: table.guildId, channelId: table.channelId, startedBy: table.startedBy, difficulty });

      await table.join();
      // Runs in the background so /game start can answer straight away.
      console.log(`Game ${game.id} started in channel ${table.channelId}`);
      void runGame(game, picked);
      return game.id;
    } catch (error) {
      activeGames.delete(table.guildId);
      if (game.id) await ports.games.end(game.id, "failed");
      throw error;
    }
  }

  async function runGame(game: Game, picked: Clip[]) {
    const { table } = game;
    let status: "finished" | "stopped" | "failed" = "finished";
    try {
      await table.tell({ type: "game-starting", clips: picked.length, easy: Boolean(table.easy) });

      for (const [index, clip] of picked.entries()) {
        if (game.stopped) break;
        await playRound(game, clip, index + 1, picked.length);
      }

      if (game.stopped) {
        status = "stopped";
        await table.tell({ type: "game-stopped" });
      } else {
        await table.tell({ type: "game-over", easy: Boolean(table.easy), scores: scoreboard(game.scores) });
      }
    } catch (error) {
      status = "failed";
      console.error("Game failed:", error);
      await table.tell({ type: "game-failed" }).catch(() => {});
    } finally {
      console.log(`Game ${game.id} ended: ${status}`);
      game.round = null;
      activeGames.delete(table.guildId);
      table.leave();
      await ports.games.end(game.id, status).catch((error) => console.error("Couldn't save the game's end:", error));
    }
  }

  async function playRound(game: Game, clip: Clip, number: number, total: number) {
    const { table, settings } = game;

    // One message and a wait, not one per second: that would spam the chat and hit Discord's rate limits.
    // Answers aren't open yet, so answers during this wait don't count.
    const seconds = settings.countdownSeconds;
    await table.tell({ type: "round-starting", number, total, seconds });
    await countdown(game, table.countdownMs ?? seconds * 1000);
    // A stopped game never reaches the database or the clip for this round.
    if (game.stopped) return;

    const options = table.easy ? pickOptions(clip.language, game.languages) : null;
    const roundId = await ports.games.addRound({ gameId: game.id, clipId: clip.id, number, options });
    const easy: EasyRound | undefined = options
      ? { options, picked: new Set(), winners: [], edits: Promise.resolve(null) }
      : undefined;

    const { answersAtStart, timerAtStart } = roundTiming(settings);
    await table.tell({ type: "listen", answersOpen: answersAtStart });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await new Promise<RoundOutcome>((resolve, reject) => {
      const round: OpenRound = { id: roundId, language: clip.language, answersOpen: answersAtStart, finish: resolve, ...(easy && { easy }) };
      game.round = round;
      if (game.stopped) return resolve("stopped");

      // In easy mode the buttons appear when answers open.
      function showButtons() {
        if (!easy || !table.easy) return;
        const shown = table.easy.showOptions(round.id, easy.options, table.easy.players.length);
        shown.catch(reject);
        easy.edits = shown.catch(() => null);
      }
      if (answersAtStart) showButtons();

      function startTimer(answersJustOpened: boolean) {
        timer = setTimeout(() => {
          // A right answer closes the round before it's saved, and that answer wins.
          if (game.round === round) resolve("timeout");
        }, table.answerWindowMs ?? settings.answerSeconds * 1000);
        table.tell({ type: "answer-time", seconds: settings.answerSeconds, answersJustOpened }).catch(reject);
      }

      if (timerAtStart) startTimer(false);

      table
        .play(clip.filePath)
        .then(() => {
          // The clip ended by itself. If the round is already over, it was cut off and there's nothing to do.
          if (game.round !== round) return;
          round.answersOpen = true;
          if (!answersAtStart) showButtons();
          if (timerAtStart) return;
          startTimer(!answersAtStart);
        })
        .catch(reject);
    }).finally(() => {
      clearTimeout(timer);
      game.round = null;
      table.stopAudio();
    });

    await ports.games.endRound(roundId);
    if (easy) {
      await editRoundMessage(easy, (view) => view.close(easy.options.indexOf(clip.language)));
      if (outcome !== "stopped") {
        const everyonePicked = outcome === "all-picked";
        await table.tell({ type: "easy-round-over", everyonePicked, language: clip.language, winners: easy.winners });
      }
    } else if (outcome === "timeout") await table.tell({ type: "time-up", language: clip.language });
  }

  // Called for every chat message. Only messages in the game's channel while answers are open count.
  async function handleGuess(guildId: string, channelId: string, userId: string, text: string, react?: ReactToGuess) {
    const game = activeGames.get(guildId);
    if (!game || game.table.channelId !== channelId) return;
    // Easy mode is played with buttons, so typing doesn't count.
    if (game.table.easy) return;
    const round = game.round;
    if (!round?.answersOpen) return;

    const correct = isRightGuess(text, round.language);
    // Close the round before any waiting, so two right answers can't both win.
    if (correct) game.round = null;

    try {
      if (correct) addPoint(game.scores, userId);
      await ports.games.saveGuess({ roundId: round.id, userId, text, correct });
      // Only a guess that counted and was saved gets a reaction.
      if (react) reactTo(react, correct);
      if (correct) await game.table.tell({ type: "guess-right", userId, language: round.language });
    } finally {
      // Even if saving or announcing fails, the game has to move on.
      if (correct) round.finish("correct");
    }
  }

  // Called for every click on an easy round's button. Returns what happened, for the private reply to the player who clicked.
  async function handleEasyPick(guildId: string, roundId: number, index: number, userId: string): Promise<PickResult> {
    const game = activeGames.get(guildId);
    const round = game?.round;
    const easyTable = game?.table.easy;
    const easy = round?.easy;
    const option = easy?.options[index];
    if (!easyTable || !round?.answersOpen || round.id !== roundId || !easy || option === undefined) {
      return { result: "round-over" };
    }
    if (!easyTable.players.includes(userId) || !easyTable.inVoice(userId)) return { result: "not-a-player" };
    // Marked before any waiting, so a quick double click only counts once.
    if (easy.picked.has(userId)) return { result: "already-picked" };
    easy.picked.add(userId);

    const correct = option === round.language;
    if (correct) {
      easy.winners.push(userId);
      addPoint(game.scores, userId);
    }
    const everyone = easy.picked.size === easyTable.players.length;
    // Close the round before any waiting, so the timer can't also end it.
    if (everyone) game.round = null;

    try {
      await ports.games.saveGuess({ roundId: round.id, userId, text: option, correct });
    } finally {
      void editRoundMessage(easy, (view) => view.showPicked(easy.picked.size, easyTable.players.length));
      // Even if saving fails, the game has to move on.
      if (everyone) round.finish("all-picked");
    }
    return { result: "picked", option };
  }

  function stopGame(guildId: string) {
    const game = activeGames.get(guildId);
    if (!game) return false;
    game.stopped = true;
    game.round?.finish("stopped");
    game.endCountdown?.();
    return true;
  }

  // A restart loses the games in memory, so don't leave them marked as running.
  // Only Discord games: a web solo game keeps its state in the database and goes on after a restart.
  async function closeLeftoverGames() {
    await ports.games.failLeftoverGames();
  }

  return { isGameRunning, startGame, handleGuess, handleEasyPick, stopGame, closeLeftoverGames };
}

// What the Discord controllers are handed: the running games and what can be done with them.
export type DiscordGames = ReturnType<typeof createDiscordGames>;
