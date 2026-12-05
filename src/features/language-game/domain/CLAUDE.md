# domain/

The game's rules, as plain TypeScript: the solo game's deadlines and what its page may see, comparing a guess, the scoreboard, picking clips and buttons, the timings and their limits, the clip upload rules, putting "My games" together. Also the types the other layers share, like `GameEvent`, `PickResult`, `SoloGame` and `SoloGameError`.

## Rules

- Imports only other files in `domain/`. No packages, not even `node:` ones, and nothing from the platform.
- No I/O: no database, no files, no Discord, no timers, no reading the clock. What a rule needs, like the time now or the list of clips, comes in as an argument.
- Problems the player can cause are thrown as typed errors (`SoloGameError` with its `problem`). The web controller decides the status code and the sentence.

## Tests

Next to each file, `*.test.ts`. They need no database and no fakes, so they run in milliseconds: `bun test src/features/language-game/domain`.
