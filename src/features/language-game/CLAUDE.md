# features/language-game/

The language game: `/game start` and `/game stop`, typed guesses in normal mode, the `easy:` buttons in easy mode, the solo game on the website at `/play`, the game's tables, its web routes (settings, clips, history, languages, play) and its dashboard sections (timings, clip upload). `index.ts` is the card that plugs it into the platform.

## Layout and imports

- `models/`: rules and data only. `game.ts` runs Discord games, `solo-game.ts` runs web solo games, `picking.ts` picks clips and buttons for both, `schema.ts` has the tables, plus `settings.ts`, `clips.ts`, `history.ts`. May use `platform/db` and `platform/logs`. Never discord.js, `@discordjs/voice`, its own `discord/` or `web/`, or `platform/discord`, `platform/voice`, `platform/web`.
- `discord/controllers/`: the command, guess and button handlers. `discord/views/`: every word the bot says (`game-messages.ts`) and the easy round's buttons (`easy-round.ts`).
- `web/controllers/`: the routes. Each checks what comes in with its own Zod schema, kept in the same file; `settings.ts` has `checkSettings`, which files each problem under the setting's name for the dashboard. The limits themselves stay in `models/settings.ts`. `web/views/sections/`: the dashboard sections. `web/views/play.ts`: the `/play` page.
- `discord/` and `web/` never import each other. No other feature is imported. `src/imports.test.ts` checks this.

## How the game talks

`game.ts` never writes text. It calls `table.tell(event)` with what happened (`round-starting`, `guess-right`, `time-up` and so on), returns a `PickResult` for an easy pick, and calls `react(correct)` on a typed guess. The controllers turn those into words with `discord/views/game-messages.ts`. To change what the bot says, change only that file. To add something new it says, add an event type in `game.ts` and its line in `game-messages.ts`.

## The web solo game

- One player, 10 clips from 10 different languages, 5 buttons per clip, one guess and 30 seconds per clip. The 30 seconds is `SOLO_ROUND_MS` in `solo-game.ts`, separate from the Discord game's dashboard timings.
- Saved in the same tables as Discord games: `games.played_on` is `web`, `guild_id` and `channel_id` are empty, and the difficulty is `easy`. A finished game shows under My games.
- State lives in the database, not in memory, and there are no timers. A round is added when its clip is handed out, and `rounds.started_at` is the start of its 30 seconds. A late answer (past 30 seconds plus 2 for the network) is refused, and a round whose time ran out is closed as wrong the next time anything touches the game. So a reload carries on, and a restart doesn't end web games: `closeLeftoverGames` only closes Discord ones.
- Starting a new game marks the player's unfinished one as `stopped`.
- No peeking: the clip's address is `/api/play/audio?game=<id>&round=<n>`, with no language or file name, and the headers say nothing about the file either. It only serves rounds already handed out in the player's own game. The right answer is only sent once the round is over, and the guess is checked on the server against the round's own 5 buttons.
- Every `/api/play/*` route is for a logged-in player, and someone else's game answers 404. The routes match whole paths only, so ids go in the query string or the JSON body.
- The model's functions take a clock, so tests check timeouts without waiting.

## Tests

- `game.test.ts` and `easy-mode.test.ts` sit here, not in `models/`, because they play whole games and check the real wording through `discord/views`.
- `discord/views/game-messages.test.ts` checks every line word for word.
- `models/clips.test.ts`, `models/solo-game.test.ts` and `web/*.test.ts` (`web/play.test.ts` for the solo game's routes).
- They need Postgres: `bun run db:up`, then `bun run check`.

## How to add

- A command: a `Command` in `discord/controllers/`, listed in `commands` in `index.ts`.
- A button: give its `customId` a new prefix, like `lobby:12`, and add a `Button` with that prefix to `buttons` in `index.ts`. The registry stops the bot at startup if two features use the same prefix.
- A route: a `Route` in `web/controllers/`, added to `routes` in `index.ts`. Say who may call it with `who`.
- A dashboard section: a `DashboardSection` in `web/views/sections/` with `html`, `css` and `script`, added to `sections`. Script names share one page, so make them unique.

## Gotchas

- The game claims voice in `game-command.ts` before it starts and gives it back in `leave`, which the game always calls when it ends. A game that fails to start releases it there too. Keep that when changing how games start.
- `onStart` closes Discord games left marked as running by a restart. Web solo games are left alone. It runs after migrations and before login.
- After any change to `models/schema.ts`, run `bunx drizzle-kit generate` for the migration and then `bun run db:check`. Never rename a table.
- Keep the exact player-facing text unless the class decides to change it; the tests check it.
