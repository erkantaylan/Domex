import { z } from "zod";
import type { Caller, Route } from "../../../../../platform/feature";
import { readBody } from "../../../../../platform/web/read-body";
import { html, methodNotAllowed, privateJson } from "../../../../../platform/web/respond";
import type { SoloGamePorts } from "../../../application/ports";
import { answerSoloRound } from "../../../application/solo-game/answer-solo-round";
import { currentSoloGame } from "../../../application/solo-game/current-solo-game";
import { nextSoloRound } from "../../../application/solo-game/next-solo-round";
import { quitSoloGame } from "../../../application/solo-game/quit-solo-game";
import { skipSoloRound } from "../../../application/solo-game/skip-solo-round";
import { soloClipPath } from "../../../application/solo-game/solo-clip-path";
import { startSoloGame } from "../../../application/solo-game/start-solo-game";
import { SOLO_ROUNDS, SoloGameError, type SoloProblem, type SoloState } from "../../../domain/solo-game";
import { playPage } from "../views/play";

// The solo game on the website. Whose game it is comes only from the login: a game id of
// someone else's game answers 404, the same as one that doesn't exist.

const PROBLEMS: Record<SoloProblem, [number, string]> = {
  "not-found": [404, "That game wasn't found."],
  "not-enough-clips": [409, "There aren't enough languages with clips to play yet. It needs clips in 10 languages."],
  "game-over": [409, "This game is over."],
  "not-current": [409, "That isn't the clip being played."],
  "already-answered": [409, "You already answered this clip."],
  "not-an-option": [400, "That answer isn't one of the buttons."],
  "round-open": [409, "Answer this clip first."],
  "too-late": [409, "Time ran out for this clip."],
};

// The clip's address has only the game and the round in it, never the language or the file.
export function audioUrl(gameId: number, round: number) {
  return `/api/play/audio?game=${gameId}&round=${round}`;
}

function forPage(state: SoloState | null) {
  if (!state) return { game: null };
  const round = state.round && { ...state.round, audio: audioUrl(state.id, state.round.number) };
  return { game: { ...state, round } };
}

// Runs a game action and answers with the game as the page may see it, or with what went wrong.
async function respond(action: () => Promise<SoloState | null>) {
  try {
    return privateJson(forPage(await action()));
  } catch (error) {
    if (!(error instanceof SoloGameError)) throw error;
    const [status, message] = PROBLEMS[error.problem];
    return privateJson({ error: message, problem: error.problem }, status);
  }
}

const badRequest = () => privateJson({ error: "That request wasn't understood." }, 400);

// What the page may send. Game ids are Postgres integers, so anything bigger is a bad request
// instead of a failed query. Other fields in the body are ignored.
const gameId = z.int32().min(1);
const roundNumber = z.int().min(1).max(SOLO_ROUNDS);

const gameAction = z.object({ game: gameId });
const roundAction = gameAction.extend({ round: roundNumber });
// Zod's max() counts characters as people see them; .length counts like the rest of the code.
const answerAction = roundAction.extend({ option: z.string().min(1).refine((text) => text.length <= 200) });

// The body of a POST, checked against what the action needs, or null when it doesn't fit.
async function readAction<T>(request: Request, schema: z.ZodType<T>) {
  const parsed = schema.safeParse(await readBody(request));
  return parsed.success ? parsed.data : null;
}

const playerId = (caller: Caller) => caller.player!.id;

// Bytes "start-end" of a file, for the audio element: it asks for parts of the clip to seek and loop.
function byteRange(header: string | null, size: number) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  let start: number;
  let end: number;
  if (!match[1]) {
    // "bytes=-500": the last 500 bytes.
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  return start <= end && start < size ? { start, end } : "unsatisfiable";
}

// The clip's address, ?game=12&round=3: only plain digits, then the same limits as in a body.
const audioQuery = z.object({
  game: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(gameId),
  round: z.string().regex(/^\d{1,2}$/).transform(Number).pipe(roundNumber),
});

// The clip of one of the player's own rounds. The headers say nothing about the file: no name, no path.
async function audio(ports: SoloGamePorts, request: Request, caller: Caller) {
  const params = new URL(request.url).searchParams;
  const query = audioQuery.safeParse({ game: params.get("game"), round: params.get("round") });
  if (!query.success) return badRequest();

  let filePath: string;
  try {
    filePath = await soloClipPath(ports, query.data.game, playerId(caller), query.data.round);
  } catch (error) {
    if (error instanceof SoloGameError) return privateJson({ error: PROBLEMS[error.problem][1] }, 404);
    throw error;
  }
  const file = Bun.file(filePath);
  if (!(await file.exists())) return privateJson({ error: "This clip's file is missing." }, 404);

  const size = file.size;
  const headers: Record<string, string> = {
    "content-type": "audio/mpeg",
    "cache-control": "private, no-store",
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
  };
  const range = byteRange(request.headers.get("range"), size);
  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
  }
  if (range) {
    const part = await file.slice(range.start, range.end + 1).arrayBuffer();
    return new Response(part, {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${range.start}-${range.end}/${size}` },
    });
  }
  return new Response(await file.arrayBuffer(), { headers });
}

// The routes, given the ports the game's steps use. index.ts decides which ones: Postgres and the real clock.
export function playRoutes(ports: SoloGamePorts): Route[] {
  async function answer(request: Request, caller: Caller) {
    const action = await readAction(request, answerAction);
    if (!action) return badRequest();
    return respond(() => answerSoloRound(ports, action.game, playerId(caller), action.round, action.option));
  }

  async function skip(request: Request, caller: Caller) {
    const action = await readAction(request, roundAction);
    if (!action) return badRequest();
    return respond(() => skipSoloRound(ports, action.game, playerId(caller), action.round));
  }

  async function next(request: Request, caller: Caller) {
    const action = await readAction(request, gameAction);
    if (!action) return badRequest();
    return respond(() => nextSoloRound(ports, action.game, playerId(caller)));
  }

  // Answers { game: null }: the page goes back to its start screen.
  async function quit(request: Request, caller: Caller) {
    const action = await readAction(request, gameAction);
    if (!action) return badRequest();
    return respond(() => quitSoloGame(ports, action.game, playerId(caller)));
  }

  return [
    // The page itself is open to anyone: it shows a login button when nobody is logged in.
    { method: "GET", path: "/play", who: "anyone", handle: () => html(playPage, 200, { "cache-control": "no-store" }) },
    { method: "GET", path: "/api/play/state", who: "player", handle: (_request, caller) => respond(() => currentSoloGame(ports, playerId(caller))) },
    { method: "POST", path: "/api/play/start", who: "player", handle: (_request, caller) => respond(() => startSoloGame(ports, playerId(caller))) },
    { method: "POST", path: "/api/play/answer", who: "player", handle: answer },
    { method: "POST", path: "/api/play/skip", who: "player", handle: skip },
    { method: "POST", path: "/api/play/next", who: "player", handle: next },
    { method: "POST", path: "/api/play/quit", who: "player", handle: quit },
    { method: "GET", path: "/api/play/audio", who: "player", handle: (request, caller) => audio(ports, request, caller) },
    ...["/api/play/state", "/api/play/start", "/api/play/answer", "/api/play/skip", "/api/play/next", "/api/play/quit", "/api/play/audio"].map(
      (path): Route => ({ method: "ANY", path, who: "player", handle: methodNotAllowed }),
    ),
  ];
}
