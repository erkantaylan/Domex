# presentation/

The game's two front doors. `discord/`: the `/game` command, typed guesses and the easy buttons (`controllers/`), every word the bot says (`views/game-messages.ts`) and the easy round's buttons (`views/easy-round.ts`). `web/`: the routes (`controllers/`), the `/play` page and the dashboard sections (`views/`).

## Rules

- Imports `application/`, `domain/` and the platform. Never `infrastructure/`, `platform/db` or drizzle: `index.ts` hands each controller its adapters, like `playRoutes(ports)` and `gameCommand(discordGames)`.
- `discord/` and `web/` never import each other.
- Controllers call the actions in `application/`. They don't hold rules: a rule goes in `domain/`.
- Each web controller checks what comes in with its own small Zod schema, kept in the same file, and turns a `SoloGameError` into its status code and sentence in one table. The setting limits themselves are in `domain/settings.ts`.
- To change what the bot says, change only `discord/views/game-messages.ts`. The tests check every line.
- Before changing markup, read `src/platform/CLAUDE.md` (Bootstrap 6 alpha, no accent edges).

## Tests

`discord/views/game-messages.test.ts` checks the wording, and `web/languages.test.ts` the public languages list. The routes' end-to-end tests sit at the feature's top, because they set up rows in Postgres.
