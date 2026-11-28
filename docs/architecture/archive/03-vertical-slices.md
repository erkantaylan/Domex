# Vertical slices (feature folders)

Each feature gets one folder that holds everything it needs: its slash command, its web routes, its page, its database queries and its tests. A tiny shared kernel holds the rest.

## The idea in plain words

Today the code is sorted a bit like a kitchen where all the knives are in one drawer and all the pans in another, for every dish at once.

Vertical slices sort it like a meal-kit box instead: one box per dish, with that dish's ingredients, recipe card and tools inside.

When you want to change "easy mode", you open the easy-mode box and almost everything you need is there.

The kitchen still has a few shared things everyone uses, like the oven and the sink. That's the kernel: the database connection, voice, the logs, the web server and the Discord client.

The rule is that boxes don't reach into each other. If one box needs something from another, it asks through that box's front label, its `index.ts`.

## The shape

```mermaid
flowchart TD
  main["index.ts: starts the bot and the web server, loads every feature"]

  subgraph features ["Feature slices"]
    normal["normal-mode"]
    easy["easy-mode"]
    game["game: rounds, scores, running games"]
    clips["clips"]
    settings["settings"]
    tokens["tokens"]
    dashboard["dashboard"]
    login["login"]
    mygames["my-games"]
    chat["live-chat"]
    voicepanel["voice-panel"]
  end

  subgraph kernel ["Shared kernel, kept tiny"]
    db["db connection"]
    voice["voice"]
    logs["logs"]
    http["web server and route table"]
    bot["Discord client and command list"]
    guard["admin check"]
  end

  main --> features
  main --> kernel
  normal --> game
  easy --> game
  game --> settings
  game --> clips
  voicepanel --> game
  mygames --> login
  dashboard --> logs
  features --> kernel
```

Arrows mean "may import from". A slice may import another slice only through its `index.ts`. The kernel never imports a slice.

## Folders

```text
src/
  index.ts                     today's index.ts, slimmed: login, register commands, start server, load features
  kernel/
    db/index.ts                from db/index.ts
    voice.ts                   from voice.ts
    logs.ts                    from logs.ts
    http.ts                    Bun.serve, the origin check and the route table, from chat-page.ts
    admin-check.ts             adminOf, from admin.ts
    feature.ts                 the Feature type: commands, routes, onMessage, onButton
  features/
    game/
      index.ts                 startGame, stopGame, isGameRunning
      game.ts                  from game.ts: rounds, timer, scores, running games
      game-command.ts          /game start and /game stop, from index.ts
      schema.ts                games, rounds, guesses tables, from db/schema.ts
      game.test.ts
    normal-mode/
      guess-listener.ts        the MessageCreate handler, from index.ts
      handle-guess.ts          handleGuess, from game.ts
    easy-mode/
      easy-buttons.ts          from easy-buttons.ts
      handle-pick.ts           handleEasyPick, from game.ts
      button-listener.ts       the button handler, from index.ts
      easy-mode.test.ts
    clips/
      clips.ts                 from clips.ts
      clips-api.ts             /api/admin/clips, from admin.ts
      schema.ts                languages, clips
      clips.test.ts
    settings/
      settings.ts              from settings.ts
      settings-api.ts          /api/admin/settings, from admin.ts
      schema.ts                gameSettings
    tokens/
      tokens.ts                admin tokens, from admin.ts
      tokens-api.ts            /api/admin/tokens and revoke, from admin.ts
      schema.ts                adminTokens
      admin-tokens.test.ts
    dashboard/
      dashboard-login.ts       /dashboard, login, logout, from admin.ts
      dashboard-page.ts        from dashboard-page.ts
      logs-api.ts              /api/admin/logs, from admin.ts
      admin.test.ts
    login/
      auth.ts                  Discord OAuth and /api/me, from auth.ts
      schema.ts                sessions
      auth.test.ts
    my-games/
      history.ts               from history.ts
      history-api.ts           /api/history, from auth.ts
    live-chat/
      chat-log.ts              the in-memory chat log and addMessage, from chat-page.ts
      chat-api.ts              /api/send, /api/channels, /api/messages
      home-page.ts             the page at /, from chat-page.ts
    voice-panel/
      voice-api.ts             /api/voice and join, leave, play
      testing-page.ts          /dashboard/testing, from chat-page.ts
      testing-page.test.ts
    ping/
      index.ts                 /ping
```

`chat-page.ts` and `admin.ts` disappear: their pieces go to the slice they belong to. `db/schema.ts` becomes one `schema.ts` per slice, and `drizzle.config.ts` points at `src/features/*/schema.ts`.

`index.ts` keeps its name, so the Dockerfile doesn't change.

## One guess, start to finish

```mermaid
sequenceDiagram
  actor Player
  participant Discord
  participant Main as index.ts
  participant Listener as normal-mode guess-listener
  participant Guess as normal-mode handle-guess
  participant Game as game slice
  participant DB as kernel db

  Player->>Discord: types the language in the game channel
  Discord->>Main: MessageCreate event
  Main->>Listener: hands the message to every feature with onMessage
  Listener->>Guess: guild, channel, user, text and a react callback
  Guess->>Game: asks for the open round of this server
  Game-->>Guess: round with the right language
  Guess->>Game: closes the round and adds a point
  Guess->>DB: saves the guess as correct
  DB-->>Guess: saved
  Guess->>Discord: react with ✅
  Guess->>Discord: table.say, player got it
  Discord-->>Player: sees ✅ and the announcement
  Guess->>Game: finish the round as correct
```

## What it's good at

A change usually lives in one folder. "Add a leaderboard" means a new `leaderboards/` folder, not edits in five places.

It's easy to show on a shared screen. You open one folder and the whole feature is there, from command to database.

Each slice is small, so files stay short and the fetch handler with complexity 35 turns into a route table where every slice adds its own lines.

Tests sit next to the code they test, so it's obvious when a feature has none.

New people, including students, can own one slice without learning the whole project.

Deleting a feature is clean: remove the folder and its line in `index.ts`.

## What it costs

The game itself doesn't split by feature. Normal mode, easy mode and later teams all share one round engine. So `game/` becomes a second, bigger kernel, and most real changes still touch it.

Slices need to read each other's data. Stats and leaderboards read games, rounds and guesses, which the game slice owns. You either expose queries through `game/index.ts`, or you allow read-only schema imports and accept a bit of leaking.

The shared kernel tends to grow. The admin check, the page layout and the Discord client all end up there, and a "tiny" kernel needs someone to say no.

Code gets duplicated on purpose. Two slices that both format a language list may each have their own copy. That's the trade, but it can feel wrong to beginners.

Splitting the schema into many files makes migrations harder to read, and drizzle needs the config change to find them all.

It doesn't, by itself, keep Discord code out of the game rules. That still needs the callback discipline `game.ts` already has. Slices organize by feature; they don't stop a slice from mixing layers inside.

It replaces the layer plan from lesson 2 Part 4. Doing both at once would be confusing, so the class would have to pick.

## Fit with the roadmap

Lesson 3, teams and lobby: a new `teams/` slice with the lobby buttons, but team scoring changes the shared `game/` engine, so it's not as clean as it sounds.

Lesson 4, website and Discord login: a good fit. `login/` and `my-games/` already exist, and a new `home/` slice adds the public page; the shared stylesheet goes in the kernel.

Lesson 5, dashboard and leaderboards: `stats/` and `leaderboards/` slices are easy to add, but both depend heavily on the game slice's tables.

Lesson 6, admin and tournament: `roles/` and `backups/` fit well; `tournament/` touches teams, game and leaderboards, so it becomes a coordinator slice.

## Moving there from today

1. Add `kernel/feature.ts` and a route table in `kernel/http.ts`. Make `chat-page.ts` use the table for its existing routes. Run the tests and commit.
2. Move `/ping` into `features/ping/` as the first slice, and have `index.ts` load features from a list. Commit.
3. Move `clips.ts`, its test and the clips API out of `admin.ts` into `features/clips/`. Commit.
4. Do the same for `settings/` and `tokens/`, one commit each.
5. Move `adminOf` to `kernel/admin-check.ts`, then move the rest of `admin.ts` and `dashboard-page.ts` into `features/dashboard/`. Commit.
6. Move `auth.ts` into `features/login/` and `history.ts` plus `/api/history` into `features/my-games/`. Commit.
7. Split what's left of `chat-page.ts` into `live-chat/` and `voice-panel/`. Delete `chat-page.ts`. Commit.
8. Move `game.ts` into `features/game/`, then move `handleGuess` to `normal-mode/` and `handleEasyPick` with `easy-buttons.ts` to `easy-mode/`. Run `game.test.ts` and `easy-mode.test.ts` after each move. Commit.
9. Move the `/game` command and the message and button handlers out of `index.ts` into their slices. Commit.
10. Split `db/schema.ts` into one file per slice and update `drizzle.config.ts`. Check that `drizzle-kit generate` makes no new migration. Commit.
11. Add a test that fails when a file imports another slice's inner files instead of its `index.ts`. Commit.

Total effort: M. Each step is a move plus import fixes, but there are many of them, and step 8 needs care because the running games live in memory.

## When I'd pick it

I'd pick it if the class keeps adding features that are mostly separate, like pages, stats and admin tools, and wants each lesson to land in its own folder.

I'd also pick it if several students will each own a feature later.

I wouldn't pick it if most upcoming work is inside the game itself, like teams and tournament rules. Then the shared `game/` folder carries all the weight and the slices are mostly decoration.

For this project, I'd call it a good fit for the website half and a weak fit for the game half.
