// Reading and saving the game timings.
import { DEFAULT_SETTINGS, settingsFromSaved, type GameSettings } from "../domain/settings";
import type { SettingsRepository } from "./ports";

// The saved settings, with any bad number replaced by its default.
export async function loadSettings(settings: SettingsRepository) {
  return settingsFromSaved(await settings.load());
}

export async function saveSettings(settings: SettingsRepository, values: GameSettings) {
  await settings.save(values);
}

// For a game about to start: a settings problem must never stop the game.
export async function settingsForNewGame(settings: SettingsRepository) {
  try {
    return await loadSettings(settings);
  } catch {
    // No error details: a database error message includes the values in the query.
    console.error("Couldn't read the game settings, so this game uses the defaults.");
    return { ...DEFAULT_SETTINGS };
  }
}
