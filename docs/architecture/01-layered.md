# Layered (core / bot / server / web)

Keep one program, but sort the code into four folders by job, with a written rule about which folder may use which, and a test that enforces it.

## The idea in plain words

Think of a restaurant. The kitchen (core) knows the recipes and keeps the pantry. The dining room (bot) is where guests on Discord sit and talk. The takeaway window (server) serves people who come in from the web. The menus on the wall (web) are just paper.

The dining room and the takeaway window both get food from the kitchen. They never walk into each other's space. If the takeaway window needs something from the dining room, say "play a clip in voice", there is one hatch between them with a short list of what you can ask for.

The kitchen doesn't care whether an order came from a table or from the window. That's why we can test the recipes without opening the restaurant.

This is the style Part 4 of the lesson 2 plan already sketches. This file fills in the details and the honest costs.

## The shape

```mermaid
flowchart TD
  main["main.ts: starts and wires everything"]
  bot["bot/: Discord client, commands, voice, buttons"]
  server["server/: web routes, login, tokens, admin API"]
  web["web/: HTML, CSS, browser code"]
  core["core/: game rules, db, clips, settings, logs, chat log"]
  hatch["core/bot-actions.ts: the one interface"]
  main --> bot
  main --> server
  bot --> core
  server --> core
  bot -.->|"implements"| hatch
  server -.->|"calls"| hatch
  server -->|"serves the files"| web
  web -.->|"shared types only"| core
```

The rules, in one place:

- `core/` may import only other `core/` files and npm packages. Never discord.js, `@discordjs/voice` or `Bun.serve`.
- `bot/` may import `core/` and the Discord packages. Never `server/` or `web/`.
- `server/` may import `core/`. Never `bot/`, and never discord.js.
- `web/` may only `import type` from `core/`.
- `main.ts` is the only file allowed to import from everywhere. It plugs the bot into the hatch and hands the hatch to the server.

## Folders

```text
src/
  main.ts                  new: migrations, start bot, start server, wire the hatch (top of today's index.ts)
  layers.test.ts           new: the import-rule check
  core/
    game.ts                from game.ts (still no discord.js types, as today)
    game.test.ts           from game.test.ts
    easy-mode.test.ts      from easy-mode.test.ts
    settings.ts            from settings.ts
    clips.ts               from clips.ts
    history.ts             from history.ts
    logs.ts                from logs.ts
    chat-log.ts            new: the in-memory chat log, cut out of chat-page.ts, with a plain ChatLine type
    bot-actions.ts         new: the hatch, today's ChatActions type from chat-page.ts
    all-languages.json     from all-languages.json
    db/
      index.ts             from db/index.ts
      schema.ts            from db/schema.ts
  bot/
    client.ts              from index.ts: intents, login, register slash commands
    commands.ts            from index.ts: /ping, /game start, /game stop
    messages.ts            from index.ts: MessageCreate, feeds the chat log and handleGuess
    actions.ts             from index.ts: the object passed to startChatPage, now "implements BotActions"
    easy-buttons.ts        from easy-buttons.ts
    voice.ts               from voice.ts
  server/
    server.ts              from chat-page.ts: Bun.serve, the origin check, a small router
    routes/voice.ts        from chat-page.ts: /api/voice, join, leave, play
    routes/chat.ts         from chat-page.ts: /api/send, /api/channels, /api/messages
    routes/languages.ts    from chat-page.ts: /api/languages
    admin.ts               from admin.ts, plus ADMIN_ONLY_PATHS next to adminOf
    auth.ts                from auth.ts
    admin.test.ts, admin-tokens.test.ts, auth.test.ts, clips.test.ts, testing-page.test.ts
  web/
    style.css              new: the one shared stylesheet (today copied inside each page string)
    home.html, home.ts     from homePage in chat-page.ts
    testing.html           from testingPage in chat-page.ts
    dashboard.html, dashboard.ts, login.html, locked.html   from dashboard-page.ts
```

Two things here differ from a quick reading of Part 4, on purpose:

- The chat log goes to `core/`, not `server/`. The bot writes to it and the server reads it. If it lived in `server/`, the bot would have to import `server/`, which the rule forbids.
- `chat-page.ts` imports `type Message` from discord.js today. Under this style the bot turns a Discord message into a plain `ChatLine` before handing it over, so the web side never sees a Discord type.

## One guess, start to finish

```mermaid
sequenceDiagram
  participant P as Player
  participant D as Discord
  participant B as bot messages.ts
  participant L as core chat-log.ts
  participant G as core game.ts
  participant DB as Postgres
  P->>D: types tagalog in the game channel
  D->>B: MessageCreate event
  B->>L: add a plain ChatLine for the web page
  B->>G: handleGuess with guild, channel, user, text and a react callback
  G->>G: is a round open here, normalise and compare
  G->>G: close the round first, add a point
  G->>DB: insert the guess, correct is true
  DB-->>G: saved
  G-)B: react callback with the tick emoji
  B-)D: message.react ✅
  G->>B: table.say, player got it, it was Tagalog
  B->>D: channel.send with no pings
  D-->>P: sees ✅ and the announcement
  G->>G: round.finish correct, next round starts
```

Notice what isn't in this picture: the server. The web chat page finds the new line on its own, because it asks `/api/messages` every 2 seconds and the server reads `core/chat-log.ts`.

## What it's good at

- It's the smallest step from today. `game.ts` already talks to Discord only through callbacks, so `core/` mostly exists already. It just needs a folder.
- Beginners can answer "where does this go?" with one question: is it rules, Discord, web routes or a page?
- The game rules stay testable without Discord or a browser, like `game.test.ts` does now.
- `chat-page.ts` stops being one fetch handler with complexity 35. Each route group becomes a small file you can read on a shared screen.
- The hatch makes the website's power over Discord visible. Today it's seven functions. If someone adds an eighth, it shows up in one file and in review.
- It stays one process and one Docker container. Shared memory (running games, the voice connection, the logs) keeps working with no new moving parts.
- The import check turns the rules into a red test instead of a code review argument.

## What it costs

- Folders are by technical job, not by feature. Teams in lesson 3 will touch `core/`, `bot/` and maybe `server/` and `web/`. You jump around more than with a feature-folder style.
- `core/` can become a junk drawer. Anything that "doesn't fit" lands there. It needs a bit of discipline to keep it about the game.
- `core/` isn't pure. `game.ts` holds running games in memory and writes to Postgres directly. That's fine at this size, but tests still need a real database, as they do today.
- The hatch tends to grow. Every web button that does something on Discord adds a function, and the bot side has to guard it (today: "a game is running"). By lesson 6 it could be 15 functions.
- It's still one process. If the bot crashes, the website goes down too, and you can't restart one without the other. In-memory data is lost on every deploy.
- Moving files breaks every import and makes `git blame` noisier for a while. The tests move too, and a few of them (like `clips.test.ts`) start the whole web server, so they don't sit neatly in one layer.
- The import check is code we have to keep up to date. A home-made check can miss tricks like dynamic `import()`.
- Layers alone don't stop `game.ts` (424 lines) or `admin.ts` from growing. You still have to split big files by hand.

## Fit with the roadmap

- Lesson 3, teams and a button lobby: team rules go in `core/game.ts` or a new `core/teams.ts`, the lobby buttons in `bot/lobby-buttons.ts` next to `easy-buttons.ts`. Good fit, nothing new in `server/`.
- Lesson 4, public website and Discord login: login is already `server/auth.ts`, past games come from `core/history.ts`, the new pages go in `web/`. This is where `web/` and `style.css` pay off.
- Lesson 5, stats and leaderboards: queries in `core/stats.ts`, routes in `server/routes/stats.ts`, pages in `web/`. The "framework or not" decision stays inside `web/` and doesn't touch the rest.
- Lesson 6, admin page and tournament: admin stays in `server/admin.ts`, roles in the database through `core/`, tournament rules in `core/`. Watch the hatch: starting a game from the web means new functions on `BotActions`.

## Moving there from today

1. Create `core/` and move `game.ts`, `settings.ts`, `clips.ts`, `history.ts`, `logs.ts`, `all-languages.json` and `db/` into it, with their tests. Fix imports. Run `bun test`. Commit.
2. Cut the chat log out of `chat-page.ts` into `core/chat-log.ts` with a plain `ChatLine` type. Make `index.ts` turn a Discord message into a `ChatLine`. Check that `chat-page.ts` no longer imports discord.js. Run the tests. Commit.
3. Move the `ChatActions` type into `core/bot-actions.ts` and rename it `BotActions`. Nothing else changes. Run the tests. Commit.
4. Create `src/main.ts` for startup: migrations, closing leftover games, starting the server and the bot. Point the Dockerfile `CMD` at `src/main.ts` instead of `src/index.ts`. Run the bot locally and try `/ping`. Commit.
5. Move Discord code into `bot/`: split `index.ts` into `client.ts`, `commands.ts`, `messages.ts` and `actions.ts`, and move `voice.ts` and `easy-buttons.ts`. Play one normal and one easy game on the test server. Commit.
6. Move `admin.ts` and `auth.ts` into `server/`. Run the tests. Commit.
7. Split `chat-page.ts` into `server/server.ts` and `server/routes/*` by topic: voice, chat, languages. Run the tests and check that the biggest function's complexity dropped well below 35. Commit.
8. Put `ADMIN_ONLY_PATHS` next to `adminOf` in `server/admin.ts`, so there's one place to see what needs a login. Run the admin tests. Commit.
9. Add `src/layers.test.ts`: read every `.ts` file, look at its imports, and fail if a file breaks the rules above. Prove it works by adding a bad import from `server/` to `bot/`, watching it go red, then removing it. Commit.
10. Move the page strings into real files under `web/`, with one `style.css`. Serve them from `server/`. Open each page in the browser, in light and dark mode. Commit.
11. Deploy to Coolify and play one game on the real server.

The import check can stay tiny. For example:

```ts
const allowed = { core: ["core"], bot: ["core", "bot"], server: ["core", "server"], web: ["core", "web"] };
const banned = { core: ["discord.js", "@discordjs/voice"], server: ["discord.js", "@discordjs/voice"] };
```

Total effort: **M**. About one lesson. Each step is 10 to 30 minutes, and none of them changes what players see.

## When I'd pick it

I'd pick it now, for this project. It's one program, one small class, and the code already leans this way, so the move is cheap and every step is safe to stop after.

I'd pick something else if we needed to run the bot and the website as separate programs, for example to restart the website without stopping a game, or if the class wanted each feature (teams, stats, tournament) kept together in one folder.
