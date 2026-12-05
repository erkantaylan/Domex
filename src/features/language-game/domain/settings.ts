// The game timings set on the dashboard, for Discord games. The web solo game has its own fixed 30 seconds.

// The choices for the two timings that aren't numbers. infrastructure/schema.ts makes its database
// types from these same lists, so the two can't drift apart.
export const ANSWERS_OPEN_CHOICES = ["during", "after"] as const;
export const TIMER_START_CHOICES = ["answers-open", "clip-end"] as const;

export type GameSettings = {
  countdownSeconds: number;
  answersOpen: (typeof ANSWERS_OPEN_CHOICES)[number];
  answerSeconds: number;
  timerStart: (typeof TIMER_START_CHOICES)[number];
};

export const DEFAULT_SETTINGS: GameSettings = {
  countdownSeconds: 5,
  answersOpen: "during",
  answerSeconds: 30,
  timerStart: "answers-open",
};

// The limits of each setting. The dashboard's form is checked against these in
// presentation/web/controllers/settings.ts, and saved settings in settingsFromSaved.
export const SECONDS_LIMITS = {
  countdownSeconds: { min: 0, max: 60 },
  answerSeconds: { min: 5, max: 300 },
} as const;

function withinLimits(value: number, name: keyof typeof SECONDS_LIMITS) {
  const { min, max } = SECONDS_LIMITS[name];
  return Number.isInteger(value) && value >= min && value <= max;
}

// The settings to use, from what was saved. Nothing saved means the defaults, and so does a number
// someone changed by hand to a bad one.
export function settingsFromSaved(saved: GameSettings | null): GameSettings {
  const settings = { ...DEFAULT_SETTINGS };
  if (!saved) return settings;
  if (withinLimits(saved.countdownSeconds, "countdownSeconds")) settings.countdownSeconds = saved.countdownSeconds;
  if (withinLimits(saved.answerSeconds, "answerSeconds")) settings.answerSeconds = saved.answerSeconds;
  settings.answersOpen = saved.answersOpen;
  settings.timerStart = saved.timerStart;
  return settings;
}

// When answers open and when the answer timer starts, from the timings.
// answersAtStart: guesses count from the moment the clip starts, not only once it has ended.
// timerAtStart: the timer starts with the clip. Otherwise it starts when the clip ends.
export function roundTiming(settings: GameSettings) {
  const answersAtStart = settings.answersOpen === "during";
  return { answersAtStart, timerAtStart: answersAtStart && settings.timerStart === "answers-open" };
}
