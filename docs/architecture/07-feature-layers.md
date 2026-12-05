# Four layers inside a feature

**Status: built** (the work was done on the `clean-architecture` branch). The language game is split into four layers, `/ping` stays one file, and `src/imports.test.ts` checks the rules. Nothing changed for players or admins: same routes, status codes, messages, Discord wording and timings, and no new migration. "What was built differently" near the end lists where the code went its own way from the plan.

06 is still the outside of the building: the platform, the features, their cards and `main.ts`. This page is about the inside of one feature. It replaces 06's `models/`, `discord/` and `web/` with four layers.

## The idea in plain words

Go back to 06's building with shops. Inside the language game's shop there used to be a kitchen (`models/`) and two counters (`discord/` and `web/`). The kitchen did two jobs at once: it knew the recipes, and it also went down to the storeroom (Postgres) itself for every ingredient. So you couldn't check a recipe without a full storeroom, and you couldn't change the storeroom without reading every recipe.

Now the shop has four rooms, from the inside out:

- `domain/` is the recipe book. The rules of the game, written as plain TypeScript: how long a clip lasts, when an answer is late, how a guess is compared, how clips and buttons are picked, what the page may see. It doesn't know Postgres, Discord or the web exist. You can test it in a blink, with no database.
- `application/` is the head cook. One action at a time ("start a solo game", "answer a clip", "quit"): get what's needed, follow the recipe, put the result away. It never walks into the storeroom. It hands a note to a hatch, and the note's shape is written down in `application/ports.ts`. Those notes are the ports.
- `infrastructure/` is the storeroom staff. They take the notes at the hatch and do the real work: SQL with drizzle, writing clip files to disk. It's the only room with SQL.
- `presentation/` is the two counters, as before: `discord/` (commands, guesses, buttons, and every word the bot says) and `web/` (routes, Zod checks at the door, pages, dashboard sections).

And `index.ts`, the feature's card from 06, gets one more job: it's where the shop is put together. It picks the real storeroom staff (the Postgres repositories, the clip files, the real clock) and hands them to the cooks and the counters. Tests put the shop together differently: with small fakes at the hatch, or with the real storeroom.

The rule that holds it all up is that every arrow points inwards. The counters and the storeroom both know the head cook's notes, but the head cook knows neither of them, and the recipe book knows nobody.

## The folders as built

```text
src/features/
  ping/
    index.ts                      /ping, still one file: it has no rules or data, so it gets no layers
  language-game/
    index.ts                      the card, the wiring, and the feature's only public door
    game.test.ts, easy-mode.test.ts             whole Discord games on Postgres, through the real wording
    play.test.ts, history.test.ts, clips.test.ts, admin.test.ts, admin-tokens.test.ts
                                  the web routes end to end, with rows set up and checked in Postgres
    domain/
      solo-game.ts                deadlines, lateness, the page's view of a game, which round can be answered, SoloGameError
      discord-game.ts             GameEvent, PickResult, normalising and comparing a guess, the scoreboard
      picking.ts                  picking clips from different languages, and the 5 buttons
      settings.ts                 the timings, their limits and defaults, when answers open and the timer starts
      clips.ts                    safe names, MP3 bytes, the size limit
      history.ts                  putting "My games" together
      game-status.ts              running, finished, stopped, failed
      all-languages.json          every language in the clip collection, as plain data
      *.test.ts                   pure unit tests: no database, no fakes
    application/
      ports.ts                    every port: Clock, ClipRepository (and ClipPicker), ClipFiles, SettingsRepository,
                                  HistoryRepository, SoloGameRepository, DiscordGameRepository, GameTable
      solo-game/
        start-solo-game.ts, answer-solo-round.ts, skip-solo-round.ts, next-solo-round.ts,
        quit-solo-game.ts, current-solo-game.ts, solo-clip-path.ts      one action each
        solo-steps.ts             two steps they share: find the player's own game, hand out a round
        solo-game.test.ts         the actions on in-memory fakes, including two answers racing
      discord-game.ts             createDiscordGames: the running Discord games, their timers and rounds
      discord-game.test.ts        failures on cue, with fakes
      game-settings.ts, clips.ts, history.ts    small actions for the dashboard and "My games"
    infrastructure/
      schema.ts                   the game's tables (moved from models/, no table changed)
      solo-game-repository.ts     SoloGameRepository on Postgres
      discord-game-repository.ts  DiscordGameRepository on Postgres
      clip-repository.ts          ClipRepository on Postgres
      clip-files.ts               ClipFiles on the server's disk, assets/<language>/<file>
      settings-repository.ts, history-repository.ts
      solo-game-repository.test.ts   the solo game's actions with the real repositories behind them
    presentation/
      discord/controllers/        game-command.ts, guesses.ts, easy-buttons.ts
      discord/views/              game-messages.ts (every word), easy-round.ts (the buttons)
      web/controllers/            play.ts, settings.ts, clips.ts, history.ts, languages.ts, each with its Zod schema
      web/views/                  play.ts, sections/timings.ts, sections/clips.ts
```

`drizzle.config.ts` now lists `platform/db/schema.ts` and `features/*/infrastructure/schema.ts`, and `scripts/import-clips.ts` imports the game's schema from there. `bun run db:check` confirms drizzle generates nothing new.

## The dependency rules

`src/imports.test.ts` checks every one of these, with the rule's sentence in the failure. Each was proved by adding a bad import to a real file, watching the check fail, and taking it out again.

- `domain/` imports nothing outside `domain/`. No packages either, not even `node:` ones: it's plain TypeScript.
- `application/` imports `domain/` and its own files, which include the ports. It may use `platform/logs`, though today it only writes with `console`, which the platform's log already captures. No packages: drizzle, discord.js and Zod belong further out.
- `infrastructure/` imports `application/` (to fill in the ports), `domain/`, `platform/db` and `platform/logs`. Never `presentation/`, the rest of the platform, discord.js or `@discordjs/voice`.
- `presentation/` imports `application/`, `domain/` and the platform. Never `infrastructure/`, `platform/db` or drizzle: SQL stays in infrastructure, and `index.ts` hands the counters their adapters. Inside it, `discord/` and `web/` still don't import each other.
- The files at the top of a feature, `index.ts` and the tests that use the whole feature, may import every layer. A layer never imports its own `index.ts`, because `index.ts` imports the layers.
- A feature may import another feature, but only that feature's `index.ts`, and never from its `domain/` or `application/`. This replaces 06's "a feature never imports another feature".
- `platform/` still never imports `features/`, and `main.ts` still plugs each feature in through its `index.ts` only.
- `bun run check:cycles` still checks that no files import each other in a circle, so two features importing each other's `index.ts` would be caught there.

`bun:test` is allowed everywhere, since tests sit next to the code they test.

## One answer, start to finish

A player on `/play` clicks a button for clip 4.

```mermaid
sequenceDiagram
  participant P as Player's browser
  participant S as platform web server
  participant C as presentation web controllers play.ts
  participant A as application answer-solo-round.ts
  participant D as domain solo-game.ts
  participant R as infrastructure solo-game-repository.ts
  participant DB as Postgres
  P->>S: POST /api/play/answer {game, round, option}
  S->>S: same-site check, who is "player": finds the logged-in player
  S->>C: answer(request, caller)
  C->>C: Zod checks the body, or answers 400
  C->>A: answerSoloRound(ports, game, player, round, option)
  A->>R: load(game, player)
  R->>DB: the game, its rounds, the player's guesses
  R-->>A: a SoloGame, plain domain types
  A->>D: playableRound, then checkAnswer
  D-->>A: right or wrong, or late, or a SoloGameError
  A->>R: closeRoundOnce(round, now, the guess, is it the last round)
  R->>DB: one transaction: end the round only if it hasn't ended, save the guess, finish the game after round 10
  R-->>A: true, or false if another request got there first
  A->>R: load again
  A->>D: soloStateOf(game, now)
  D-->>A: what the page may see, with the answer now that the clip is over
  A-->>C: the state
  C->>C: adds the clip's address, or turns a SoloGameError into its status and sentence
  C-->>P: 200 with the game, or 409 "You already answered this clip."
```

Who chose the ports? `index.ts` did, once, when the bot started: `playRoutes({ games: soloGameRepository, clips: clipRepository, clock: () => new Date() })`. The controller never knows it's Postgres, and the action never knows it's the web.

Quit is shorter: the controller calls `quitSoloGame`, which checks the game is the player's own and calls `stopIfRunning`. That's one conditional update ("stopped, only where it's still running"), so quitting a game that has just finished leaves it finished.

## What it's good at

- The rules can be tested on their own, fast. `domain/` has 24 tests that need no database and run in milliseconds. Before, checking "is an answer 2 seconds after the deadline late?" meant a game in Postgres.
- The steps can be tested on fakes, for what Postgres can't easily do on cue: two answers for the same clip arriving together, a first clip that can't be handed out, a guess that fails to save, settings that can't be read.
- Each file answers one question. "What happens when someone answers?" is `answer-solo-round.ts`, about 20 lines. "What is late?" is `isLate` in `domain/solo-game.ts`. "What's the SQL?" is in `infrastructure/`.
- The ports are a list of everything the game needs from the outside, in one file. That's a good map before changing the database, or adding a second front door.
- The safety that relied on single SQL statements is still there, and now it has a name: `closeRoundOnce`, `addRoundUnlessTaken`, `stopIfRunning`, `failLeftoverGames`. The application never reads and then writes to decide one of these.
- Features can now share through each other's `index.ts`. A leaderboard mixing game wins and voice time, 06's open problem, now has a door, if the class wants one.

## What it costs

- More files and more hops. The solo game was one 309-line file; now it's a rules file, seven small action files with a shared steps file, a ports file and a repository. "Where is a guess saved?" is three files: the action, the port and the repository. On a shared screen, that's more jumping around.
- Controllers became functions that take their ports (`playRoutes(ports)`), and `index.ts` grew a wiring part. That's one more idea for students: who makes what.
- Fakes can pass where Postgres would fail. The fakes are kept small, and the Postgres tests stayed: the solo game's actions run against the real repositories in `infrastructure/solo-game-repository.test.ts`, and whole games run on Postgres in `game.test.ts` and `easy-mode.test.ts`.
- Ports designed with only today's code in mind will change. They're only as wide as the game needs now, plus `ClipPicker`, the two methods the games use, so their fakes stay small.
- Loading a whole solo game per request reads its guesses too, a few more small queries than before. It's a single player's game of at most 10 rounds, so it doesn't matter yet.
- The old Layered MVC questions ("model, controller or view?") became two: "which layer?" and, in presentation, "Discord or web?".

## What was built differently

- The tests that use the whole feature sit at its top, next to `index.ts`, not in `presentation/`. The brief put end-to-end tests in presentation, but the web tests set up and check rows with the schema, which presentation may not import. The top of a feature is the one place allowed to use every layer, so `game.test.ts` and `easy-mode.test.ts` (already there in 06) were joined by `play.test.ts`, `history.test.ts`, `clips.test.ts`, `admin.test.ts` and `admin-tokens.test.ts`. Only `languages.test.ts`, which needs no database, stayed in `presentation/web/`.
- The Discord game's actions aren't one file each. `application/discord-game.ts` makes them together with `createDiscordGames(ports)`, which `index.ts` calls once. Start, guess, pick and stop all work on the same live games in memory: the timers, the open round each game is waiting on, the scores. Splitting them would mean passing that inner state between files, which is harder to read for no gain. Its rules did move out to `domain/`.
- The Discord and voice side of a game, `GameTable`, is a port, but it's built in `presentation/discord/controllers/game-command.ts`, not in `infrastructure/`, and it's handed over with each game, not once in `index.ts`. It's made of Discord calls and the bot's words for one channel, and infrastructure may not touch Discord.
- Small actions share a file by area: `game-settings.ts` (load, save, settings for a new game), `clips.ts` (list, count, upload) and `history.ts`. Each action is still one function. A file each for one-line actions would be ceremony.
- The audio route still reads the clip's file in the web controller, to answer the browser's byte-range requests. The action only checks the round is the player's own and gives back the path. Serving bytes over HTTP is a web job, like the platform's other responses.
- Two rules were added beyond the brief, so "the only place with SQL" is really checked: presentation may not import `platform/db` or drizzle, and a layer may not import its own `index.ts`.
- `domain/all-languages.json`, the list behind `/api/languages`, is plain data, so it went to `domain/` with the other knowledge about the game.
- The schema's two timing enums are made from the lists in `domain/settings.ts`, so the database and the dashboard's form can't drift apart. The values and their order didn't change, and drizzle generates nothing new.
- Picking clips now uses the same shuffle as picking buttons. Before, it sorted by a random number. Both are fair, and players can't tell the difference.
- Looking at a solo game now always reads it again after closing a clip whose time ran out, even when another request closed it first. Before, it used what it had read before trying. So the page gets a fresher answer in a race, and nothing else changes.
- The Discord game's repository sets "now" itself when it saves an end, as the old code did, rather than taking a clock: its timers are real anyway, and no test needs a fake time there. The solo game takes a `Clock` port, as before.
- Stopping a player's running solo games is still two statements, the games first and then their open rounds, as before. It was never one transaction, and the brief kept behaviour as it is.

## Still to do by hand

Nothing has been tried on the test server since the move. Try `/ping`, one normal and one easy game, each dashboard section, and a whole game at `/play` with sound, including the Quit game button. The tests cover the code, but nobody has played on Discord or in a browser since the move. `scripts/import-clips.ts` was only typechecked, not run. Then deploy to Coolify and play a quick game on the real server: it isn't deployed yet.
