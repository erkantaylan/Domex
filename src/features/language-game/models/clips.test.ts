import { expect, test } from "bun:test";
import { checkClipNames, looksLikeMp3 } from "./clips";

const mp3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);

test("names that could point outside the clips folder are refused", () => {
  for (const [language, name] of [
    ["..", "a.mp3"],
    ["../etc", "a.mp3"],
    ["Spanish", "../a.mp3"],
    ["Spanish", "..\\a.mp3"],
    ["Spanish", ".hidden.mp3"],
    ["", "a.mp3"],
    ["Spanish", "a.exe"],
    ["The apple is red", "a.mp3"],
  ]) {
    expect(checkClipNames(language!, name!)).not.toBeNull();
  }
  expect(checkClipNames("Old Church Slavonic", "Clip_1.mp3")).toBeNull();
});

test("only MP3 content counts as an MP3", () => {
  expect(looksLikeMp3(mp3)).toBe(true);
  expect(looksLikeMp3(new Uint8Array([0xff, 0xfb, 0x90]))).toBe(true);
  expect(looksLikeMp3(new TextEncoder().encode("<html>"))).toBe(false);
});
