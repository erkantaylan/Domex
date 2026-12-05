// The rules of the Discord game that need no Discord, no timers and no database.

export const ROUNDS_PER_GAME = 3;

// What happened in a game, for the channel to hear. The game says what happened; presentation/discord/views picks the words.
export type GameEvent =
  | { type: "game-starting"; clips: number; easy: boolean }
  // seconds is the countdown before the clip, 0 for none.
  | { type: "round-starting"; number: number; total: number; seconds: number }
  // answersOpen is whether guesses count from the moment the clip starts.
  | { type: "listen"; answersOpen: boolean }
  // answersJustOpened is set when answers open at the end of the clip, together with the answer time.
  | { type: "answer-time"; seconds: number; answersJustOpened: boolean }
  | { type: "guess-right"; userId: string; language: string }
  // A normal round where nobody got it in time.
  | { type: "time-up"; language: string }
  | { type: "easy-round-over"; everyonePicked: boolean; language: string; winners: string[] }
  | { type: "game-stopped" }
  // scores are best first, and only players who got at least one right.
  | { type: "game-over"; easy: boolean; scores: { userId: string; score: number }[] }
  | { type: "game-failed" };

// What happened to an easy-mode pick, for the private reply to the player who clicked.
export type PickResult =
  | { result: "round-over" }
  | { result: "not-a-player" }
  | { result: "already-picked" }
  | { result: "picked"; option: string };

// Capitals and extra spaces don't count against a player.
export function normalise(text: string) {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export const isRightGuess = (text: string, language: string) => normalise(text) === normalise(language);

// One more point for the player.
export function addPoint(scores: Map<string, number>, userId: string) {
  scores.set(userId, (scores.get(userId) ?? 0) + 1);
}

// Best first.
export function scoreboard(scores: ReadonlyMap<string, number>) {
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([userId, score]) => ({ userId, score }));
}
