import { expect, test } from "bun:test";
import { claimVoice, voiceOwner } from "./owner";

test("only one feature holds voice on a server at a time", () => {
  const release = claimVoice("owner-test-1", "language-game");
  expect(release).not.toBeNull();
  expect(voiceOwner("owner-test-1")).toBe("language-game");
  expect(claimVoice("owner-test-1", "karaoke")).toBeNull();

  // Another server is separate.
  const other = claimVoice("owner-test-2", "karaoke");
  expect(other).not.toBeNull();
  other!();

  release!();
  expect(voiceOwner("owner-test-1")).toBeNull();
});

test("releasing twice never frees someone else's claim", () => {
  const first = claimVoice("owner-test-3", "language-game")!;
  first();
  const second = claimVoice("owner-test-3", "karaoke")!;
  first();
  expect(voiceOwner("owner-test-3")).toBe("karaoke");
  second();
  expect(voiceOwner("owner-test-3")).toBeNull();
});
