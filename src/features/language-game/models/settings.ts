import { db } from "../../../platform/db";
import { answersOpen, gameSettings, timerStart } from "../infrastructure/schema";

export type GameSettings = {
  countdownSeconds: number;
  answersOpen: "during" | "after";
  answerSeconds: number;
  timerStart: "answers-open" | "clip-end";
};

export const DEFAULT_SETTINGS: GameSettings = {
  countdownSeconds: 5,
  answersOpen: "during",
  answerSeconds: 30,
  timerStart: "answers-open",
};

// The limits of each setting. The dashboard's form is checked against these in
// web/controllers/settings.ts, and a saved row against them in loadSettings.
export const SECONDS_LIMITS = {
  countdownSeconds: { min: 0, max: 60 },
  answerSeconds: { min: 5, max: 300 },
} as const;
export const ANSWERS_OPEN_CHOICES = answersOpen.enumValues;
export const TIMER_START_CHOICES = timerStart.enumValues;

function withinLimits(value: number, name: keyof typeof SECONDS_LIMITS) {
  const { min, max } = SECONDS_LIMITS[name];
  return Number.isInteger(value) && value >= min && value <= max;
}

// The saved settings. No row yet means the defaults, and so does a number someone changed by hand to a bad one.
export async function loadSettings(): Promise<GameSettings> {
  const [row] = await db.select().from(gameSettings).limit(1);
  if (!row) return { ...DEFAULT_SETTINGS };
  const settings = { ...DEFAULT_SETTINGS };
  if (withinLimits(row.countdownSeconds, "countdownSeconds")) settings.countdownSeconds = row.countdownSeconds;
  if (withinLimits(row.answerSeconds, "answerSeconds")) settings.answerSeconds = row.answerSeconds;
  settings.answersOpen = row.answersOpen;
  settings.timerStart = row.timerStart;
  return settings;
}

export async function saveSettings(settings: GameSettings) {
  await db
    .insert(gameSettings)
    .values({ id: 1, ...settings })
    .onConflictDoUpdate({ target: gameSettings.id, set: settings });
}

// For a game about to start: a settings problem must never stop the game.
export async function settingsForNewGame() {
  try {
    return await loadSettings();
  } catch {
    // No error details: a database error message includes the values in the query.
    console.error("Couldn't read the game settings, so this game uses the defaults.");
    return { ...DEFAULT_SETTINGS };
  }
}
