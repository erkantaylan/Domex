# application/

The game's actions: what happens, step by step, when someone starts a solo game, answers a clip, quits, starts a Discord game, saves the timings or uploads a clip. Each action loads what it needs, applies the rules from `domain/`, and saves the result, all through the ports.

## Rules

- `ports.ts` lists every port: what the actions need from outside, written as types (`SoloGameRepository`, `ClipPicker`, `Clock`, `GameTable` and the rest). The actions only ever call these.
- Imports `domain/` and its own files. It may use `platform/logs`, but `console` already goes to the platform's log. No packages, and never `infrastructure/`, `presentation/`, the rest of the platform or another feature.
- Each action is one function that takes its ports first, like `startSoloGame(ports, userId)`. The solo game has a file per action in `solo-game/`. The Discord game's actions share live games in memory, so `discord-game.ts` makes them together with `createDiscordGames(ports)`.
- When two requests could race, don't read and then write here. Ask the port for one change that can't be split, like `closeRoundOnce`, and act on what it answers.

## Tests

`*.test.ts` next to the actions, with small in-memory fakes of the ports. Use them for what Postgres can't do on cue: races, failed saves, missing data. Whole games on the real database are tested at the feature's top.
