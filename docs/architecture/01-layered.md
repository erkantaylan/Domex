# Layered MVC (models, two front doors, controllers and views)

Keep one program, put the game rules and data in `models/`, and give Discord and the web each their own controllers and views on top of the same models, with a test that checks who may import whom.

## The idea in plain words

Think of a restaurant. The kitchen is the **model**: it knows the recipes, keeps the pantry and knows which dishes are cooking right now. The waiters are the **controllers**: they take an order, carry it to the kitchen and bring back the result. The plate and the menu are the **view**: what the guest actually sees.

This restaurant has two front doors. One is the Discord dining room, where players sit and talk. The other is the web counter, where people come in from a browser. Each door has its own waiters and its own plates, but there's only one kitchen. So a guess saved from Discord and a game shown on the website are always the same guess.

Two things in this restaurant aren't food, waiters or plates. The sound system that plays clips is a **service**: the kitchen asks for "play this" and doesn't care how. And there's one small hatch between the dining room and the web counter, with a short list of what the counter may ask the dining room to do, like "post this message" or "join voice".

One more honest twist. Most restaurants work order in, plate out. A game of Language Jungle is more like a tasting menu: once it starts, the kitchen sends course after course at its own pace and rings a bell each time. The waiters don't ask; the kitchen tells them.

This is the same move as Part 4 of the lesson 2 plan, with MVC names and one extra split: controllers and views get separate folders on each side.

## The shape

```mermaid
flowchart TD
  main["main.ts: starts and wires everything"]
  subgraph discordDoor ["Discord front door"]
    dc["discord/controllers: slash commands, chat messages, buttons"]
    dv["discord/views: round messages, N/M picked, buttons, reactions, scoreboard"]
    voice["discord/services/voice.ts: the voice connection and player"]
    acts["discord/services/bot-actions.ts: does the web's requests on Discord"]
  end
  subgraph webDoor ["Web front door"]
    wc["web/controllers: voice, chat, pages, admin, login routes"]
    wv["web/views: HTML pages, one stylesheet, JSON reply helpers"]
  end
  models["models/: game rules, running games, db, clips, settings, history, logs, chat log"]
  hatch["services/bot-actions.ts: the one list of what the web may ask"]
  main --> dc
  main --> wc
  dc -->|"start, guess, pick, stop"| models
  wc -->|"read and save"| models
  dc --> dv
  wc --> wv
  models -.->|"table.say, react, showPicked"| dv
  models -.->|"table.join, play, leave"| voice
  wc -.->|"calls"| hatch
  acts -.->|"implements"| hatch
```

The rules, in one place:

- `models/` may import only `models/` and npm packages like drizzle. Never discord.js, `@discordjs/voice`, `Bun.serve`, or any other folder.
- `services/bot-actions.ts` is types only. It may `import type` from `models/` and nothing else.
- `discord/` may import `models/`, `services/`, discord.js and `@discordjs/voice`. Never `web/`.
- `web/` may import `models/` and `services/`. Never `discord/`, discord.js or `@discordjs/voice`.
- Inside each door: controllers may use views and services. Views never import controllers, and only `import type` from `models/`, because showing something should never change it.
- `main.ts` is the only file allowed to import from everywhere.

Where MVC fits awkwardly, said honestly:

- **Time.** Classic MVC is request in, response out. A game runs for minutes with countdowns and a 30-second timer, long after `/game start` has answered. So the model has to push. It already does: `GameTable` in `game.ts` is a list of callbacks (`say`, `showOptions`, and `react` on a guess), and `EasyRoundView` is even called a view already. In MVC words, the Discord controller hands the model a set of views to notify. That's the observer idea from the original MVC, not the web-framework version.
- **Voice.** The voice connection is neither a view nor a model. It's a long-lived Discord connection with one audio player. So it's a service inside the Discord door. The model reaches it only through `table.join`, `table.play`, `table.stopAudio` and `table.leave`, and the web reaches it only through the hatch.
- **Shared memory.** Running games stay in `models/game.ts`. The chat log moves to `models/chat-log.ts` with a plain `ChatLine`. It must not live on the web side: the Discord controller writes to it, so the bot would have to import `web/`. Recent logs stay in `models/logs.ts`. The admin's login sessions and the wrong-password counter stay in `web/`, because only the web uses them.
- **Text in the model.** Today `game.ts` writes the sentences the bot says, including Discord mentions like `<@id>`, and picks the ✅ and ❌ emoji. That's view work. Moving it out is step 11 below, and it can wait.

## Folders

```text
src/
  main.ts                     new: logs, migrations, close leftover games, start web and bot, wire the hatch (top of index.ts)
  layers.test.ts              new: the import-rule check
  models/
    game.ts                   from game.ts: rules, running games, timers; GameTable is its observer hook
    game.test.ts, easy-mode.test.ts
    settings.ts, clips.ts, history.ts, logs.ts, all-languages.json
    chat-log.ts               new: the chat log cut out of chat-page.ts, with a plain ChatLine
    admin-tokens.ts           new: the token queries cut out of admin.ts
    sessions.ts               new: the login session queries cut out of auth.ts
    db/index.ts, db/schema.ts
  services/
    bot-actions.ts            new: today's ChatActions type from chat-page.ts, renamed BotActions
  discord/
    client.ts                 from index.ts: intents, login, register commands, load recent chat into the log
    controllers/
      commands.ts             from index.ts: /ping and handleGameCommand
      messages.ts             from index.ts: MessageCreate, turns a Message into a ChatLine, calls handleGuess
      buttons.ts              from index.ts: InteractionCreate and handleEasyButton
    views/
      easy-round.ts           from easy-buttons.ts: the 5 buttons, "N/M picked", and the button id the controller reads
      game-messages.ts        step 11: the sentences, mentions and scoreboard now inside game.ts
    services/
      voice.ts                from voice.ts
      bot-actions.ts          from index.ts: the object passed to startChatPage, now "implements BotActions"
  web/
    server.ts                 from chat-page.ts: Bun.serve, the origin check, a small route table
    controllers/
      voice.ts                from chat-page.ts: /api/voice, join, leave, play
      chat.ts                 from chat-page.ts: /api/send, /api/channels, /api/messages
      pages.ts                from chat-page.ts: /, /dashboard/testing, /api/languages
      admin.ts                from admin.ts: /dashboard and /api/admin/*
      admin-login.ts          from admin.ts: adminOf, login, logout, the try counter, ADMIN_ONLY_PATHS
      auth.ts                 from auth.ts: /auth/*, /api/me, /api/history (plain HTTP to Discord, no discord.js)
    views/
      respond.ts              json, html, privateJson and redirect with their headers; no view file per JSON reply
      style.css               new: the one stylesheet, today copied into each page string
      home.html, home.ts      from homePage in chat-page.ts
      testing.html            from testingPage in chat-page.ts
      dashboard.html, login.html, locked.html   from dashboard-page.ts
      message-page.ts         from messagePage in auth.ts
    admin.test.ts, admin-tokens.test.ts, auth.test.ts, clips.test.ts, testing-page.test.ts
```

## One guess, start to finish

```mermaid
sequenceDiagram
  participant P as Player
  participant D as Discord
  participant C as C discord controllers messages.ts
  participant L as M models chat-log.ts
  participant G as M models game.ts
  participant DB as Postgres
  participant V as V discord views
  P->>D: types tagalog in the game channel
  D->>C: MessageCreate event
  C->>L: add a plain ChatLine for the web page
  C->>G: handleGuess with guild, channel, user, text and a react callback
  G->>G: is a round open here, normalise and compare
  G->>G: close the round first, add a point
  G->>DB: insert the guess, correct is true
  DB-->>G: saved
  G-)V: react callback, a right guess
  V-)D: message.react ✅
  G->>V: table.say, the player got it, it was Tagalog
  V->>D: channel.send with no pings
  D-->>P: sees ✅ and the announcement
  G->>G: round finishes, the next countdown starts
```

The controller's job ends after it calls `handleGuess`. Everything after that is the model telling the views, through the callbacks the controller handed it. The web isn't in this picture: its chat page asks `/api/messages` every 2 seconds, and the web chat controller reads `models/chat-log.ts`.

## What it's good at

- It's a small step from today. `game.ts` is already a model with an observer hook, and `EasyRoundView` is already a view by name.
- Three questions place any file: does it decide or remember (model), receive a click or a request (controller), or show something (view)? And which door?
- Both doors share one set of models, so Discord and the website can't disagree about the rules, the settings or a player's history.
- The 35-complexity `fetch` handler disappears into small controller files you can read on a shared screen.
- After step 11, all the bot's wording lives in `discord/views/`. When the class votes on the bot's name and personality, only views change, and the game tests don't break.
- It stays one process and one container. Running games, the voice connection and the logs keep working with no new moving parts.

## What it costs

- Folders are by job, not by feature. Teams in lesson 3 will touch `models/`, `discord/controllers/` and `discord/views/`, and maybe the web too. You jump around more than with feature folders.
- It has more folders than plain layers: `controllers/` and `views/` twice, plus `services/` in two places. On a shared screen, "which controllers folder?" is a real question.
- MVC means different things in different frameworks. Students who know web MVC expect request in, response out, and the game loop doesn't work that way. The "model pushes to views" part needs explaining.
- Until step 11, "models know nothing about Discord" is only true for imports. `game.ts` still writes `<@id>` mentions and picks the emoji.
- The models aren't pure. `game.ts` holds running games and timers and writes to Postgres directly, so tests still need a real database, as they do today.
- `models/` can become a junk drawer. The chat log, logs and sessions are kept there because both doors need them, not because they're about the game.
- The hatch tends to grow. Every web button that does something on Discord adds a function, and the Discord side has to guard it ("a game is running"). By lesson 6 it could be 15 functions.
- Views here aren't just templates. The web pages carry their own browser code that polls the API, so each page is a small app of its own.
- It's still one process. If the bot crashes, the website goes down too, and in-memory data is lost on every deploy.
- Moving files breaks every import and makes `git blame` noisier for a while. A home-made import check can also miss tricks like dynamic `import()`.

## Fit with the roadmap

- Lesson 3, teams and a button lobby: team rules in `models/teams.ts`, the lobby in `discord/controllers/lobby.ts` and `discord/views/lobby.ts`. New team announcements are a good moment for the "text out of the model" step.
- Lesson 4, public website and Discord login: login is already `web/controllers/auth.ts`, past games come from `models/history.ts`, new pages go in `web/views/`. This is where real page files and `style.css` pay off.
- Lesson 5, stats and leaderboards: queries in `models/stats.ts`, routes in `web/controllers/stats.ts`, pages in `web/views/`. A live leaderboard is a push to the browser, which MVC alone doesn't answer: polling works, or an event bus (proposal 04).
- Lesson 6, admin page and tournament: admin stays in `web/controllers/admin.ts`, roles go in `models/roles.ts`, tournament rules in `models/`. Starting a game from the web means new functions on `BotActions`, so watch the hatch.

## Moving there from today

1. Create `models/` and move `game.ts`, `settings.ts`, `clips.ts`, `history.ts`, `logs.ts`, `all-languages.json` and `db/` into it, with the game tests. Fix imports. Run `bun test`. Commit.
2. Cut the chat log out of `chat-page.ts` into `models/chat-log.ts` with a plain `ChatLine`. Make `index.ts` turn a Discord message into a `ChatLine`. Check that `chat-page.ts` no longer imports discord.js. Run the tests. Commit.
3. Move the `ChatActions` type into `services/bot-actions.ts` and rename it `BotActions`. Nothing else changes. Commit.
4. Create `src/main.ts` for startup and point the Dockerfile `CMD` at it instead of `src/index.ts`. Run the bot locally and try `/ping`. Commit.
5. Build the Discord door: split `index.ts` into `client.ts`, the three controllers and `services/bot-actions.ts`. Move `voice.ts` to `discord/services/` and `easy-buttons.ts` to `discord/views/easy-round.ts`. Play one normal and one easy game on the test server. Commit.
6. Start the web views: pull `json`, `html`, `privateJson` and `redirect` into `web/views/respond.ts`, and move the page strings into `web/views/` as they are. Run the tests. Commit.
7. Split the `fetch` handler in `chat-page.ts` into `web/server.ts` and the voice, chat and pages controllers. Run the tests and check that the biggest function's complexity dropped well below 35. Commit.
8. Split `admin.ts` and `auth.ts`: token and session queries into `models/`, the login check and `ADMIN_ONLY_PATHS` into `web/controllers/admin-login.ts`, routes into the admin and auth controllers. Run the admin and login tests. Commit.
9. Add `src/layers.test.ts`. Prove it works by adding a bad import from `web/` to `discord/`, watching it go red, then removing it. Commit.
10. Turn the page strings into real files with one `style.css`. Open each page in the browser, in light and dark mode. Commit.
11. Can wait for lesson 3: move the wording out of the model. Replace `table.say(text)` with named calls like `roundStarting`, `guessRight`, `timeUp` and `gameOver`, let `discord/views/game-messages.ts` write the sentences and mentions, and pass `react` a right or wrong instead of an emoji. Change `game.test.ts` to check the calls instead of the sentences. Commit.
12. Deploy to Coolify and play one game on the real server.

The import check can stay tiny. `Bun.Transpiler` can list a file's imports, and the rules fit in two lists:

```ts
const allowed = { models: ["models"], services: ["models"], discord: ["models", "services", "discord"], web: ["models", "services", "web"] };
const banned = { models: ["discord.js", "@discordjs/voice"], services: ["discord.js", "@discordjs/voice"], web: ["discord.js", "@discordjs/voice"] };
```

Total effort: **M**, at the top end. Steps 1 to 10 are about one lesson, a little more than plain layers because of steps 6 and 8. Step 11 is about 30 minutes more, and none of the steps changes what players see.

## When I'd pick it

I'd pick it now, for this project. It's one program and one small class, the code already has a model that pushes to views, and every step is safe to stop after. The MVC names are a bonus: students will meet them again in job ads and in frameworks like Rails, Laravel or ASP.NET.

I'd pick something else if we needed the bot and the website as separate programs, so the website could restart without stopping a game, or if the class wanted each feature (teams, stats, tournament) kept together in one folder.
