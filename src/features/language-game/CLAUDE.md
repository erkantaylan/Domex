# features/language-game/

The language game: `/game start` and `/game stop`, typed guesses in normal mode, the `easy:` buttons in easy mode, the game's tables, its web routes (settings, clips, history, languages) and its dashboard sections (timings, clip upload). `index.ts` is the card that plugs it into the platform.

## Layout and imports

- `models/`: rules and data only. `game.ts` runs games, `schema.ts` has the tables, plus `settings.ts`, `clips.ts`, `history.ts`. May use `platform/db` and `platform/logs`. Never discord.js, `@discordjs/voice`, its own `discord/` or `web/`, or `platform/discord`, `platform/voice`, `platform/web`.
- `discord/controllers/`: the command, guess and button handlers. `discord/views/`: every word the bot says (`game-messages.ts`) and the easy round's buttons (`easy-round.ts`).
- `web/controllers/`: the routes. `web/views/sections/`: the dashboard sections.
- `discord/` and `web/` never import each other. No other feature is imported. `src/imports.test.ts` checks this.

## How the game talks

`game.ts` never writes text. It calls `table.tell(event)` with what happened (`round-starting`, `guess-right`, `time-up` and so on), returns a `PickResult` for an easy pick, and calls `react(correct)` on a typed guess. The controllers turn those into words with `discord/views/game-messages.ts`. To change what the bot says, change only that file. To add something new it says, add an event type in `game.ts` and its line in `game-messages.ts`.

## Tests

- `game.test.ts` and `easy-mode.test.ts` sit here, not in `models/`, because they play whole games and check the real wording through `discord/views`.
- `discord/views/game-messages.test.ts` checks every line word for word.
- `models/clips.test.ts` and `web/*.test.ts`.
- They need Postgres: `bun run db:up`, then `bun run check`.

## How to add

- A command: a `Command` in `discord/controllers/`, listed in `commands` in `index.ts`.
- A button: give its `customId` a new prefix, like `lobby:12`, and add a `Button` with that prefix to `buttons` in `index.ts`. The registry stops the bot at startup if two features use the same prefix.
- A route: a `Route` in `web/controllers/`, added to `routes` in `index.ts`. Say who may call it with `who`.
- A dashboard section: a `DashboardSection` in `web/views/sections/` with `html`, `css` and `script`, added to `sections`. Script names share one page, so make them unique.

## Gotchas

- The game claims voice in `game-command.ts` before it starts and gives it back in `leave`, which the game always calls when it ends. A game that fails to start releases it there too. Keep that when changing how games start.
- `onStart` closes games left marked as running by a restart. It runs after migrations and before login.
- After any change to `models/schema.ts`, run `bunx drizzle-kit generate` for the migration and then `bun run db:check`. Never rename a table.
- Keep the exact player-facing text unless the class decides to change it; the tests check it.
