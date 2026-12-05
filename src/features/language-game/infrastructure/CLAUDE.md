# infrastructure/

The game's tables (`schema.ts`) and the adapters that fill in the ports from `application/ports.ts`: the Postgres repositories (solo games, Discord games, clips, settings, history) and `clip-files.ts`, which writes clips to `assets/<language>/<file>`. The only place with SQL.

## Rules

- Imports `application/` (for the port types), `domain/`, `platform/db` and `platform/logs`, and packages like drizzle. Never `presentation/`, the rest of the platform, discord.js or `@discordjs/voice`.
- Turn rows into domain types here. No drizzle row leaves this folder.
- A change two requests could race on is one statement or one transaction, with a name that says so: `closeRoundOnce`, `addRoundUnlessTaken`, `stopIfRunning`, `failLeftoverGames`.
- `index.ts` is the only file that picks these adapters and hands them out.

## Schema

- `drizzle.config.ts` finds this file as `features/*/infrastructure/schema.ts`. A schema file anywhere else makes drizzle think its tables should be dropped.
- After any change, run `bunx drizzle-kit generate` for the migration and then `bun run db:check`. Never rename a table.

## Tests

`solo-game-repository.test.ts` runs the solo game's actions with these repositories on Postgres. Run `bun run db:up` first, then `bun run check`.
