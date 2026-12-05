import { expect, test } from "bun:test";
import { DEFAULT_SETTINGS, roundTiming, settingsFromSaved } from "./settings";

test("nothing saved means the defaults", () => {
  expect(settingsFromSaved(null)).toEqual(DEFAULT_SETTINGS);
});

test("a saved number outside its limits, or not whole, falls back to its default", () => {
  const saved = { countdownSeconds: -3, answersOpen: "after", answerSeconds: 9999, timerStart: "clip-end" } as const;
  expect(settingsFromSaved(saved)).toEqual({ ...DEFAULT_SETTINGS, answersOpen: "after", timerStart: "clip-end" });
  expect(settingsFromSaved({ ...DEFAULT_SETTINGS, countdownSeconds: 2.5 }).countdownSeconds).toBe(DEFAULT_SETTINGS.countdownSeconds);
  expect(settingsFromSaved({ ...DEFAULT_SETTINGS, countdownSeconds: 0, answerSeconds: 300 })).toMatchObject({ countdownSeconds: 0, answerSeconds: 300 });
});

test("when answers open and when the timer starts", () => {
  const timing = (answersOpen: "during" | "after", timerStart: "answers-open" | "clip-end") =>
    roundTiming({ ...DEFAULT_SETTINGS, answersOpen, timerStart });
  expect(timing("during", "answers-open")).toEqual({ answersAtStart: true, timerAtStart: true });
  expect(timing("during", "clip-end")).toEqual({ answersAtStart: true, timerAtStart: false });
  // Answers after the clip: the timer can only start then, whatever it says.
  expect(timing("after", "answers-open")).toEqual({ answersAtStart: false, timerAtStart: false });
  expect(timing("after", "clip-end")).toEqual({ answersAtStart: false, timerAtStart: false });
});
