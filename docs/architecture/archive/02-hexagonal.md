# Hexagonal (ports and adapters)

The game rules sit in the middle and say what they need through small interfaces called ports. Discord, the web, Postgres and test fakes plug into those ports from the outside.

## The idea in plain words

Think of a games console. The console is the game. It has sockets on the back: one for the TV, one for the controller, one for power.

The console doesn't care which TV you plug in. It only cares that the plug fits the socket.

In our project, the game rules are the console. The sockets are called ports: "something I can talk in", "something that plays a sound", "somewhere I save a guess". Discord, Postgres and the website are the plugs, called adapters.

In a test, we plug in a pretend TV and a pretend controller, and the game can't tell the difference.

The good news: `game.ts` already does half of this. It never imports discord.js. It talks to Discord through `GameTable`, with callbacks like `table.say`, `table.play` and `react`. Those callbacks are ports already, we just never called them that.

The other half is missing. `game.ts` still imports `db` and the drizzle tables directly, calls `console.log`, `setTimeout` and `Math.random` itself. That's why `game.test.ts` needs a real Postgres to run and waits on real timers.

## The shape

```mermaid
flowchart TB
  subgraph driving ["Driving adapters: they call the core"]
    DChat["Discord commands, chat and buttons"]
    WebApi["Web routes and admin API"]
    Tests["Tests"]
  end
  subgraph hex ["The hexagon: game core"]
    Api["Game API: start, guess, pick, stop"]
    Rules["Game rules: rounds, scores, easy mode"]
    Ports["Ports: Table, Voice, Clock, ClipStore, GameStore, SettingsStore, Log"]
  end
  subgraph driven ["Driven adapters: the core calls them through ports"]
    DTable["Discord table and easy buttons"]
    DVoice["Discord voice"]
    Pg["Postgres stores"]
    MemLog["In-memory log"]
    SysClock["System clock and random"]
    Fakes["Fakes: memory store, hand-turned clock"]
  end
  Main["main.ts plugs everything in at start"]
  BotCtl["Bot control: send, join voice, play a test clip"]
  DChat --> Api
  WebApi --> Api
  Tests --> Api
  Api --> Rules
  Rules --> Ports
  DTable -.->|"implements"| Ports
  DVoice -.->|"implements"| Ports
  Pg -.->|"implements"| Ports
  MemLog -.->|"implements"| Ports
  SysClock -.->|"implements"| Ports
  Fakes -.->|"implements"| Ports
  WebApi --> BotCtl
  DTable -.->|"implements"| BotCtl
  Main --> driving
  Main --> driven
```

The arrows only point inwards. The core knows the ports, never the adapters.

One honest wrinkle: the website also moves the bot around (send a message, join voice, play a test clip). That isn't a game rule, so it's a second small port, `BotControl`, between two adapters. Today it already exists as `ChatActions` in `chat-page.ts`.

## Folders

```text
src/
  main.ts                    from index.ts: reads settings, builds every adapter, plugs them into the core
  core/
    ports.ts                 GameTable, EasyTable, EasyRoundView, ReactToGuess from game.ts, plus Voice, Clock, ClipStore, GameStore, SettingsStore, Log
    game.ts                  game.ts without db, console or setTimeout: takes its ports in createGame(ports)
    settings.ts              settings.ts rules only: GameSettings, DEFAULT_SETTINGS, checkSettings
    clip-rules.ts            clips.ts rules only: checkClipNames, looksLikeMp3, MAX_CLIP_BYTES
    game.test.ts             game.test.ts and easy-mode.test.ts, now on fakes, no Postgres
  adapters/
    discord/
      client.ts              index.ts: the client, slash commands, MessageCreate and InteractionCreate
      table.ts               index.ts: builds a GameTable from a voice channel
      easy-buttons.ts        easy-buttons.ts as it is
      voice.ts               voice.ts as it is, behind the Voice port
      chat-feed.ts           chat-page.ts: addMessage and the in-memory chat lines
      bot-control.ts         index.ts: the ChatActions object handed to the web
    web/
      server.ts              chat-page.ts: Bun.serve and a small router, no more one big fetch
      routes/voice.ts        chat-page.ts: /api/voice routes
      routes/chat.ts         chat-page.ts: /api/send, /api/channels, /api/messages
      routes/languages.ts    chat-page.ts: /api/languages and all-languages.json
      admin.ts               admin.ts
      auth.ts                auth.ts
      pages/                 dashboard-page.ts, plus homePage and testingPage out of chat-page.ts
    postgres/
      db.ts                  db/index.ts
      schema.ts              db/schema.ts
      game-store.ts          the inserts and updates from game.ts: games, rounds, guesses
      clip-store.ts          pickClips and languagesWithClips from game.ts, listClipPaths and saveClip from clips.ts
      settings-store.ts      loadSettings, saveSettings, settingsForNewGame from settings.ts
      history.ts             history.ts as it is
    log/
      memory-log.ts          logs.ts
    clock/
      system-clock.ts        setTimeout and Math.random, wrapped
  testing/
    fake-table.ts            fakeTable from game.test.ts
    memory-game-store.ts     a GameStore that keeps rows in arrays
    manual-clock.ts          a clock the test moves forward by hand
```

## One guess, start to finish

```mermaid
sequenceDiagram
  actor Player
  participant Discord
  participant Bot as Discord adapter
  participant Core as Game core
  participant Store as Postgres GameStore
  participant Table as Discord table
  participant Voice as Discord voice
  Player->>Discord: types swahili in the game's chat
  Discord->>Bot: MessageCreate event
  Bot->>Bot: add the line to the chat feed
  Bot->>Core: handleGuess with guild, channel, user, text and a react callback
  Core->>Core: is a round open in this channel, and is the guess right
  Core->>Core: close the round first and add a point
  Core->>Store: saveGuess with round, user, text, correct
  Store-->>Core: saved
  Core-)Table: react with ✅
  Table-)Discord: message.react
  Core->>Table: say that the player got it, it was Swahili
  Table->>Discord: channel.send
  Core->>Core: finish the round
  Core->>Voice: stopAudio
```

## What it's good at

Testing the game without anything real. With a memory store and a hand-turned clock, a whole three-round game runs in milliseconds. Today the tests need Postgres and real sleeps.

Hard timing bugs become easy to test. "Two right answers arrive at the same moment" or "stop during the countdown" can be set up step by step with the manual clock.

It protects the part that will grow the most: the rules. Teams, lives and tournaments all land in `core/`, and none of that code needs to know about Discord.

It builds on what we already have. `GameTable`, `ReactToGuess`, `EasyRoundView`, `ChatActions` and the `Fetcher` in `auth.ts` are all ports in spirit.

The core's imports become a simple rule a script can check: nothing in `core/` imports discord.js, drizzle or Bun.

Swapping an outside piece gets cheaper. If voice on Bun ever breaks, only `adapters/discord/voice.ts` changes.

## What it costs

More files and more jumps. "Where is a guess saved?" now means: `core/game.ts`, then `core/ports.ts`, then `adapters/postgres/game-store.ts`. For beginners watching a screen, that's three files instead of one.

Ports are guesses about the future. If we design `GameStore` before lesson 3, we'll probably reshape it when teams arrive.

Fakes can lie. A memory store doesn't enforce unique indexes or foreign keys, so a test can pass while Postgres would fail. We'd need a few shared "contract" tests that run against both the fake and the real store.

Postgres features leak through. `onConflictDoNothing`, `returning` and transactions don't map neatly onto a plain interface, so either the port gets Postgres-shaped or we lose them.

It mostly helps the game core. Most of the rest is web routes, logins and stats queries, where a port in front of every query adds ceremony and little safety.

It doesn't fix `chat-page.ts` by itself. Splitting that fetch handler is the same work in any style.

The shared memory is still there. Running games, the chat feed and the log still live in one process. Hexagonal makes the wiring visible in `main.ts`, but it doesn't remove it.

## Fit with the roadmap

Lesson 3, teams and a button lobby: strong fit. Teams are rules in the core, the lobby is a new Discord adapter, and both can be tested with fakes.

Lesson 4, public website and past games: neutral. It's mostly the web adapter and a history read. The hexagon neither helps nor hurts.

Lesson 5, stats dashboard and leaderboards: weak fit. These are read queries. I'd let the web read Postgres directly instead of forcing every query through a port.

Lesson 6, admin page and tournament: mixed. Tournament rules fit the core well. Clip and role management is plain create, read, update and delete, and gains little.

## Moving there from today

1. Create `core/ports.ts` and move `GameTable`, `EasyTable`, `EasyRoundView` and `ReactToGuess` into it. No behaviour change. Run the tests.
2. Add a `Log` port. `game.ts` logs through it instead of `console`. `main.ts` passes in the memory log. Run the tests.
3. Turn the game's exports into `createGame(ports)`, which returns start, guess, pick and stop. Wire it in `index.ts`. Run the tests.
4. Add a `GameStore` port. Move the drizzle inserts and updates from `game.ts` into `adapters/postgres/game-store.ts`. Tests still use Postgres. Run the tests.
5. Add `ClipStore` and `SettingsStore` the same way, for `pickClips`, `languagesWithClips` and `settingsForNewGame`. Run the tests.
6. Split `join`, `play`, `stopAudio` and `leave` out of `GameTable` into a `Voice` port. Run the tests.
7. Add a `Clock` port for timers and random picks. Remove `answerWindowMs` and `countdownMs` from the table, since tests now use the manual clock.
8. Write a memory `GameStore` and a short contract test that runs against both stores. Move the rule tests onto fakes.
9. Move the Discord files into `adapters/discord/` and the web files into `adapters/web/`, splitting `chat-page.ts` one route group at a time.
10. Add a check that fails if anything in `core/` imports discord.js, drizzle or an adapter.

Total effort: M. Steps 1 to 8 are a few small commits each. Step 9 is the same split the lesson 2 plan already asks for.

## When I'd pick it

I'd pick it when the game rules are the heart of the project and keep growing, and when we want fast, reliable tests for tricky timing. That's true for lessons 3 and 6.

I wouldn't apply it to the whole app. For this class I'd put a hexagon around the game core only, and keep the website, login and stats as plain layers that talk to Postgres directly, much like the `core/`, `bot/`, `server/` plan in lesson 2.
