# features/language-game/

The language game: `/game start` and `/game stop`, typed guesses in normal mode, the `easy:` buttons in easy mode, the solo game on the website at `/play`, the game's tables, its web routes (settings, clips, history, languages, play) and its dashboard sections (timings, clip upload). `index.ts` is the card that plugs it into the platform.

## Layout and imports

Four layers, each with its own short `CLAUDE.md`. The whole picture is in `docs/architecture/07-feature-layers.md`.

- `domain/`: the rules, plain TypeScript, no packages and no I/O.
- `application/`: the actions, one function each, talking only to the ports in `application/ports.ts`.
- `infrastructure/`: `schema.ts` and the adapters that fill in the ports with Postgres and files. The only place with SQL.
- `presentation/`: `discord/` and `web/`, controllers and views, with each route's Zod schema.
- `index.ts`: the card, and the wiring. It makes the real adapters, hands them to `createDiscordGames` and to the controllers (`playRoutes(ports)`, `settingsRoutes(repository)` and so on), and it's the only file another feature or `main.ts` may import.
- The tests that use the whole feature sit at the top too, next to `index.ts`: it's the one place that may import every layer.
- Arrows point inwards only: presentation and infrastructure know application and domain, application knows domain, domain knows nobody. `src/imports.test.ts` checks this.

## How the game talks

`application/discord-game.ts` never writes text. It calls `table.tell(event)` with what happened (`round-starting`, `guess-right`, `time-up` and so on), returns a `PickResult` for an easy pick, and calls `react(correct)` on a typed guess. Those types are in `domain/discord-game.ts`. The controllers turn them into words with `presentation/discord/views/game-messages.ts`. To change what the bot says, change only that file. To add something new it says, add an event type in `domain/discord-game.ts` and its line in `game-messages.ts`.

The `GameTable` port (Discord and voice for one game) is built in `presentation/discord/controllers/game-command.ts` and handed over with each game.

## The web solo game

- One player, 10 clips from 10 different languages, 5 buttons per clip, one guess and 30 seconds per clip. The 30 seconds is `SOLO_ROUND_MS` in `domain/solo-game.ts`, separate from the Discord game's dashboard timings.
- Saved in the same tables as Discord games: `games.played_on` is `web`, `guild_id` and `channel_id` are empty, and the difficulty is `easy`. A finished game shows under My games.
- State lives in the database, not in memory, and there are no timers. A round is added when its clip is handed out, and `rounds.started_at` is the start of its 30 seconds. A late answer (past 30 seconds plus 2 for the network) is refused, and a round whose time ran out is closed as wrong the next time anything touches the game. So a reload carries on, and a restart doesn't end web games: `failLeftoverGames` only closes Discord ones.
- Starting a new game marks the player's unfinished one as `stopped`.
- No peeking: the clip's address is `/api/play/audio?game=<id>&round=<n>`, with no language or file name, and the headers say nothing about the file either. It only serves rounds already handed out in the player's own game. The right answer is only sent once the round is over, and the guess is checked on the server against the round's own 5 buttons.
- Every `/api/play/*` route is for a logged-in player, and someone else's game answers 404. The routes match whole paths only, so ids go in the query string or the JSON body.
- The actions get a `Clock` port, so tests check timeouts without waiting.

## Tests

- `domain/*.test.ts`: the rules, with no database and no fakes.
- `application/*.test.ts` and `application/solo-game/solo-game.test.ts`: the actions on small in-memory fakes of the ports.
- `infrastructure/solo-game-repository.test.ts`: the solo game's actions with the real repositories, on Postgres.
- At the top: `game.test.ts` and `easy-mode.test.ts` play whole Discord games on Postgres and check the real wording; `play.test.ts`, `history.test.ts`, `clips.test.ts`, `admin.test.ts` and `admin-tokens.test.ts` call the routes through the real server.
- `presentation/discord/views/game-messages.test.ts` checks every line word for word.
- Most need Postgres: `bun run db:up`, then `bun run check`.

## How to add

- A rule: a pure function in `domain/`, with a test next to it.
- An action: a function in `application/` that takes its ports first. If it needs something new from outside, add it to a port in `application/ports.ts`, fill it in in `infrastructure/`, and pass it in `index.ts`.
- A command: a `Command` in `presentation/discord/controllers/`, listed in `commands` in `index.ts`.
- A button: give its `customId` a new prefix, like `lobby:12`, and add a `Button` with that prefix to `buttons` in `index.ts`. The registry stops the bot at startup if two features use the same prefix.
- A route: a `Route` in `presentation/web/controllers/`, added to `routes` in `index.ts`. Say who may call it with `who`.
- A dashboard section: a `DashboardSection` in `presentation/web/views/sections/` with `html`, `css` and `script`, added to `sections`. Script names share one page, so make them unique.

## Gotchas

- The game claims voice in `game-command.ts` before it starts and gives it back in `leave`, which the game always calls when it ends. A game that fails to start releases it there too. Keep that when changing how games start.
- `onStart` closes Discord games left marked as running by a restart. Web solo games are left alone. It runs after migrations and before login.
- Changes that two requests could race on are one statement or one transaction in the repository (`closeRoundOnce`, `addRoundUnlessTaken`, `stopIfRunning`, `failLeftoverGames`). Don't turn them into a read in the action and then a write.
- After any change to `infrastructure/schema.ts`, run `bunx drizzle-kit generate` for the migration and then `bun run db:check`. Never rename a table. Its two timing enums come from `domain/settings.ts`.
- Keep the exact player-facing text unless the class decides to change it; the tests check it.
