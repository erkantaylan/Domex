# Platform + features (Layered MVC inside each feature)

**Status: built.** All seven steps below are done in the code, and so is 01's step 11 (the wording out of `game.ts`). What's left is trying it on the test server and deploying to Coolify, which the teacher does. "What was built differently" near the end lists where the code went its own way.

**The inside of a feature has changed since: see [07, four layers inside a feature](07-feature-layers.md).** The platform, the cards and `main.ts` are still as described here. But a feature's `models/`, `discord/` and `web/` became `domain/`, `application/`, `infrastructure/` and `presentation/`, and a feature may now import another feature through its `index.ts`. Where this page talks about `models/` or "a feature never imports another feature", read 07 instead. This page is kept as the record of how 06 was planned and built; the parts 07 replaced (the import rules, the folders inside `features/language-game/`, and the paths in "Fit with the roadmap") are marked where they appear.

The bot becomes a shared platform that knows no game rules, with each feature, starting with the language game and `/ping`, plugged into it as its own folder with its own small Layered MVC.

## The idea in plain words

Think of a building with shops in it. The building has the front door, the lifts, the electricity, the fire alarm and one loudspeaker system. It doesn't sell anything itself. Each shop rents a unit. It brings its own counter, its own stock and its own staff, and it tells the building a few things on a form: our name, which doorbell is ours, whether we want the post that comes in, and which window we'd like on the street.

The language game is one shop. `/ping` is a tiny kiosk next to it. Later, more shops will move in, like one that keeps track of how long people spend in voice channels.

The building is `src/platform/`: the Discord client, the voice connection, the web server, the database and the logs. The shops are `src/features/<name>/`. Inside each shop it's the same Layered MVC from [proposal 01](archive/01-layered.md): `models/` is the kitchen, controllers are the waiters, views are the plates.

The house rules are short. The building never walks into a shop. Shops never walk into each other. And the loudspeaker has one microphone, so only one shop can use it at a time. The teacher chose this shape. It builds on 01, so most of 01's reasoning still holds inside each feature.

## The shape

```mermaid
flowchart TD
  main["main.ts: starts the platform, plugs in each feature"]
  subgraph platform ["src/platform: shared, knows no game rules"]
    registry["discord: client and command registry"]
    voice["voice: one connection per server, with an owner"]
    web["web: Bun.serve, route table, admin and player login, tokens"]
    db["db: connection, migrations, login and token tables"]
    logs["logs: recent log and chat log"]
  end
  subgraph features ["src/features: one folder each"]
    ping["ping: /ping"]
    game["language-game: models, discord, web"]
    later["voice-time: not built today"]
  end
  main --> platform
  main -->|"plugs in"| features
  registry -->|"commands, buttons by prefix, chat messages"| game
  registry -->|"/ping"| ping
  web -->|"routes and dashboard sections"| game
  game -->|"claims voice for a game"| voice
  game -->|"own tables, same migrations"| db
  later -.->|"would listen to voice joins and leaves"| registry
```

### The feature contract

The arrows from the platform to a feature are calls through the feature's card, never imports. Each feature exports one card from its `index.ts`, and today it holds only what ping and the game need:

```ts
type Feature = {
  name: string;
  commands?: { data: SlashCommandBuilder; run: (interaction: ChatInputCommandInteraction<"cached">) => Promise<void> }[];
  buttons?: { prefix: string; run: (interaction: ButtonInteraction<"cached">) => Promise<void> }[];
  onMessage?: (message: Message) => void; // having one means "I want chat messages"
  routes?: Route[];                      // { method, path, who: "anyone" | "player" | "admin" | "admin-or-token", handle }
  sections?: DashboardSection[];         // some HTML, its CSS and a small script, still strings
  onStart?: () => Promise<void>;         // runs after migrations, before login
};
```

- The registry registers every feature's commands on the test server in one call, as `index.ts` does today. Buttons are routed by the part of the `customId` before the first colon. Easy mode already uses `easy:`, so nothing about its buttons changes.
- Every chat message goes into the platform's chat log first. Then bots and DMs are skipped, and the message goes to each feature that has `onMessage`. Ping doesn't, so it never sees chat.
- Two features asking for the same command name or button prefix stop the bot at startup with a clear error, not a quiet clash.
- The `who` on each route replaces two hand-kept lists, `ADMIN_ONLY_PATHS` in `chat-page.ts` and `TOKEN_PATHS` in `admin.ts`. The game's `onStart` is today's `closeLeftoverGames`.

### The voice owner rule

There's one voice connection per server and one audio player. Today `index.ts` protects it by hand: the web page's join and play buttons check `isGameRunning` first. The platform makes that a rule. A feature calls `claimVoice(guildId, "language-game")` and gets back a release function, or `null` if someone else holds it. The game claims when it starts and releases when it ends, even when it fails. The admin voice panel on `/dashboard/testing` only works while nobody holds voice.

### The import rules

> Replaced in part by 07. `platform/` never importing `features/`, and `discord/` and `web/` not importing each other (now inside `presentation/`), still hold. The rules about `models/`, `discord/` and `web/`, and "a feature never imports another feature", are the old ones: today's rules are in [07's dependency rules](07-feature-layers.md#the-dependency-rules), and `src/imports.test.ts` checks those.

- `platform/` never imports `features/`.
- A feature never imports another feature.
- A feature's `models/` never imports discord.js, `@discordjs/voice`, its own `discord/` or `web/`, or `platform/discord`, `platform/voice` and `platform/web`. It may use `platform/db` and `platform/logs`.
- Inside a feature, `discord/` and `web/` don't import each other, the same as in 01.
- `main.ts` is the only file that imports from everywhere, and `src/imports.test.ts` checks all of this.

## Folders

> The `platform/` part of this tree is still right. The `features/language-game/` part is how 06 first built it: since 07, its `models/`, `discord/` and `web/` are gone. For today's folders inside a feature, see [07's folders as built](07-feature-layers.md#the-folders-as-built).

```text
src/
  main.ts                       from index.ts: logs, migrations, every feature's onStart, web, bot, the feature list
  imports.test.ts               new: the import-rule check
  platform/
    feature.ts                  new: the Feature, Route and DashboardSection types
    bot-actions.ts              from chat-page.ts: today's ChatActions type, renamed BotActions
    discord/
      client.ts                 from index.ts: intents, login, load recent chat into the chat log
      registry.ts               new: registers commands, routes commands, buttons and chat messages
      bot-actions.ts            from index.ts: the object passed to startChatPage, now "implements BotActions"
    voice/
      voice.ts                  from voice.ts: the connection and the one player
      owner.ts                  new: claimVoice and release
    web/
      server.ts                 from chat-page.ts: Bun.serve, the origin check, the route table, the who check
      respond.ts                json, html, privateJson and redirect, today copied in three files
      admin-login.ts, admin-tokens.ts   from admin.ts: adminOf, login, logout, the try counter, the token routes
      player-login.ts           from auth.ts: /auth/*, /api/me, readCookie, the current player
      dashboard.ts              new: puts the dashboard together from every feature's sections
      controllers/
        voice-panel.ts          from chat-page.ts: /api/voice, join, leave, play, /dashboard/testing
        chat.ts                 from chat-page.ts: /api/send, /api/channels, /api/messages
        logs.ts                 from admin.ts: /api/admin/logs
        home.ts                 from chat-page.ts: the page at /
      views/
        home.ts, testing.ts     from homePage and testingPage in chat-page.ts, still strings
        frame.ts, login.ts, locked.ts, sections/tokens.ts, sections/logs.ts   from dashboard-page.ts
      admin.test.ts, admin-tokens.test.ts, auth.test.ts, testing-page.test.ts
    db/
      index.ts                  from db/index.ts: connection and migrations
      schema.ts                 from db/schema.ts: sessions and admin_tokens
    logs/
      logs.ts                   from logs.ts: the recent log and redact
      chat-log.ts               new: cut out of chat-page.ts, with a plain ChatLine
  features/
    ping/
      index.ts                  from index.ts: /ping, about ten lines, no models or web
    language-game/
      index.ts                  the card: /game, the easy: prefix, onMessage, routes, sections, onStart
      models/
        schema.ts               from db/schema.ts: languages, clips, games, rounds, guesses, game_settings
        game.ts, settings.ts, clips.ts, history.ts, all-languages.json
      game.test.ts, easy-mode.test.ts   built: here, not in models/, since they check the wording through discord/views
      discord/
        controllers/game-command.ts   from index.ts: handleGameCommand, builds the GameTable, claims voice
        controllers/guesses.ts, controllers/easy-buttons.ts   from index.ts: the handleGuess call and handleEasyButton
        views/easy-round.ts           from easy-buttons.ts
        views/game-messages.ts        built: 01's step 11, every word the game says
      web/
        controllers/settings.ts, controllers/clips.ts   from admin.ts: /api/admin/settings and /api/admin/clips
        controllers/history.ts        from auth.ts: /api/history, using the platform's player login
        controllers/languages.ts      from chat-page.ts: /api/languages
        views/sections/timings.ts, views/sections/clips.ts   from dashboard-page.ts
        clips.test.ts
```

`chat-page.ts`, `admin.ts`, `auth.ts`, `dashboard-page.ts` and `index.ts` disappear. `drizzle.config.ts` gets a list of schema files: `platform/db/schema.ts` and `features/*/models/schema.ts` (since 07, `features/*/infrastructure/schema.ts`). Migrations stay in one `drizzle/` folder, one sequence, and no table is renamed. `scripts/import-clips.ts` imports the game's schema file instead of `src/db/schema`.

## One guess, start to finish

```mermaid
sequenceDiagram
  participant P as Player
  participant D as Discord
  participant R as platform discord registry
  participant CL as platform logs chat-log
  participant C as game discord controllers guesses
  participant G as game models game.ts
  participant DB as Postgres
  participant V as game discord views
  P->>D: types tagalog in the game channel
  D->>R: MessageCreate event
  R->>CL: add a plain ChatLine
  R->>R: not a bot, in a server, find features with onMessage
  R->>C: onMessage, ping has none so only the game gets it
  C->>G: handleGuess with guild, channel, user, text and a react callback
  G->>G: round open here, normalise and compare, close the round, add a point
  G->>DB: insert the guess, correct is true
  DB-->>G: saved
  G-)C: react callback, a right guess
  C->>V: which emoji for a right guess
  C-)D: message.react ✅
  G->>C: table.tell, a guess-right event with the player and Tagalog
  C->>V: gameMessage turns the event into a sentence
  C->>D: channel.send with no pings
  D-->>P: sees ✅ and the announcement
```

From the controller on, this is exactly 01. The new part is the top: the registry, not a hand-written `if` in `index.ts`, decides who hears the message.

## What it's good at

- It matches how the teacher sees the bot: a building with shops, not a game with extras bolted on.
- A new feature is a new folder plus one line in `main.ts`. Nobody edits a growing `if` chain in `InteractionCreate` or the web server.
- The 35-complexity `fetch` handler becomes a route table, and each route says who may call it. Two lists that must be kept in step by hand today become one field.
- The voice owner rule writes down what the `isGameRunning` checks in `index.ts` do today by hand, so a second feature that wants voice can't quietly break a game.
- Inside a feature, the 01 questions still place every file: model, controller or view, and Discord or web. And game work in lessons 3 to 6 stays in one folder, `features/language-game/`, instead of spreading across `models/`, `discord/` and `web/` at the top.
- `/ping` as a real feature means the registry has two users from day one, so it's tested by real use, not only by a plan.
- Switching a feature off is removing one line in `main.ts`. Its tables stay, its commands disappear at the next start. And it stays one process and one container, like today.

## What it costs

- A plugin system with one or two plugins is guesswork. We don't know what the third feature will need. So the contract is only as general as ping and the game need, plus the obvious slots for voice tracking, and it will change when a real third feature arrives.
- More folders than 01. There's `controllers/` in the platform and in each feature, so "which web folder?" is a real question on a shared screen. And there's one more hop when reading: "Who handles `/game`?" means `main.ts`, then the game's card, then the controller.
- Features can't share. A leaderboard that mixes game wins and voice time has no home: it would need the platform to carry the data, or the two features to become one.
- The platform still shows game things. The home page at `/` lists languages and "My games", which are the game's. Until the home page is also built from parts, the platform's view knows the game's routes by name.
- The schema is in several files, so drizzle needs a list in its config, and a mistake there can generate a migration that drops tables. Checking that `drizzle-kit generate` makes nothing new is part of every schema move.
- Startup order matters: migrations, then each feature's `onStart`, then the web server and login. Getting it wrong could mark a brand-new game as failed.
- Everything 01 costs still applies inside the game: tests still need a real Postgres. (`game.ts` no longer writes Discord text: the wording moved into views.)
- It's still one process. If the bot crashes, the website goes down too, and in-memory data is lost on every deploy.

## Fit with the roadmap

> Written before 07. The ideas hold, but the paths inside a feature are the old ones: where this says `models/`, read `domain/` for rules, `application/` for actions and `infrastructure/` for tables and queries. Where it says `discord/` or `web/`, read `presentation/discord/` or `presentation/web/`.

- Lesson 3, teams and a button lobby: all inside `language-game`: `models/teams.ts`, `discord/controllers/lobby.ts`, `discord/views/lobby.ts`. The lobby's buttons get a `lobby:` prefix, which is why `buttons` is a list from the start.
- Lesson 4, public website and Discord login: player login is already in `platform/web`. The public home page stays in the platform, and the game adds its parts through routes. This is a good moment to build the home page from parts too.
- Lesson 5, dashboard, mix-ups and leaderboards: queries in `language-game/models/stats.ts`, routes and new dashboard sections in `language-game/web/`. The platform's dashboard doesn't change.
- Lesson 6, admin page, roles, backups and tournament: roles and backups belong to the whole bot, so they go in `platform/db` and `platform/web`. Tournament rules go in `language-game/models/`.
- Voice-time tracking, after lesson 6 or whenever the class asks for it: a new `features/voice-time/` folder and one line in `main.ts`. The slots it needs are named now but not built:
  - Listening to voice joins and leaves. That's Discord's `voiceStateUpdate` event, and the `GuildVoiceStates` intent is already on. The registry would pass it on to each feature with an `onVoiceState`, the same way it passes chat messages.
  - A startup hook to close sessions left open by a restart. That's `onStart`, which the game already uses for `closeLeftoverGames`.
  - Its own tables in `features/voice-time/models/schema.ts`, added as the next migration in the same sequence, and its own stats page as web routes and a dashboard section.
  - It never claims voice: it only watches who comes and goes, so the owner rule doesn't get in its way.
  - Privacy, said plainly: recording when someone is in voice is personal data. People in the server should be told before it's switched on. An opt-out and a limit on how long sessions are kept are both worth deciding before it's built.

## Moving there from today

Each step ends with `bun test` passing and a commit.

1. Create `platform/db` and `platform/logs`. Move `db/index.ts` and `logs.ts` there. Cut the chat log out of `chat-page.ts` into `platform/logs/chat-log.ts` with a plain `ChatLine`, so `chat-page.ts` stops importing discord.js. Split `db/schema.ts`: sessions and admin tokens into `platform/db/schema.ts`, the game's tables into `features/language-game/models/schema.ts`. Point `drizzle.config.ts` and `scripts/import-clips.ts` at the new files, and check that `drizzle-kit generate` makes no new migration.
2. Add `platform/feature.ts` and `platform/discord/registry.ts`. Move `/ping` into `features/ping/index.ts` as the first feature. Turn `index.ts` into `main.ts` with a feature list, and leave a one-line `src/index.ts` that imports `./main` so the Dockerfile keeps working until step 7. Run the bot locally and try `/ping`.
3. Move the game into `features/language-game`: `game.ts`, `settings.ts`, `clips.ts`, `history.ts` and `all-languages.json` into `models/` with their tests, the `/game` command, guess and easy-button handlers into `discord/controllers/`, and `easy-buttons.ts` into `discord/views/easy-round.ts`. Move `voice.ts` to `platform/voice/` and add `claimVoice`. Give the game its card. Play one normal and one easy game on the test server.
4. Split the 35-complexity `fetch` handler in `chat-page.ts` into `platform/web/server.ts` with a route table and the `who` field. Move admin login, tokens, player login and the voice panel and chat routes into `platform/web`. Move the game's settings, clips, history and languages routes into `features/language-game/web/`. Check that the biggest function's complexity is well below 35.
5. Put the dashboard together from sections: the platform's tokens and logs, the game's timings and clip upload. Page HTML stays in strings today. Open the dashboard in the browser and use each section once.
6. Add `src/imports.test.ts`. Prove it works by adding a bad import from `features/ping` into `features/language-game`, watching it go red, then removing it.
7. Point the Dockerfile `CMD` at `src/main.ts` and delete the one-line `index.ts`. Deploy to Coolify and play a quick game on the real server.

Total effort: **L**, at the low end. It's about one and a half lessons: 01's work, plus the registry, the voice owner rule, the sections and the schema split. No step changes what players see. Moving the bot's wording out of `game.ts`, step 11 in 01, was done as well.

## What was built differently

- Checks first: `main.ts` builds the registry before anything else, so two features with the same command or button prefix stop the bot before migrations run, not after.
- Routes can use the method `ANY`, which answers every method that has no route of its own on that path. The home page uses it.
- The card has a `stats` slot: numbers a feature adds to the dashboard's log answer. The game uses it for the clip count, so the platform's log section doesn't query the game's tables.
- A `DashboardSection` has no title field: its heading is part of its HTML. It has a `css` field instead, so each section brings its own styles and the frame keeps only the shared ones. The frame has its own error line for a failed logout.
- When another feature holds voice, `/game start` answers "I'm busy in voice right now. Try again in a moment." Only the game uses voice today, so players can't see it yet.
- Step 11 from 01 went this way: `game.ts` calls `table.tell(event)` with what happened, returns a `PickResult` for easy picks and calls `react(correct)`. `discord/views/game-messages.ts` turns those into the same words as before. The whole-game tests moved from `models/` to the feature folder, because they check the words through the views and `models/` may not import `discord/`.
- Step 7's deploy is left to the teacher. The code side is done: the Dockerfile starts `src/main.ts`, and `src/index.ts` is gone.

## When I'd pick it

The teacher picked it, and I agree with the reason. The bot is going to do more than one thing, and every new thing would otherwise land in the same `index.ts` and the same `fetch` handler. Putting a building around the game now, while there are only two shops, is cheaper than doing it with five. I'd pick something else if the bot were only ever going to be the language game. Then the platform is ceremony, and plain 01 is enough.

## Open questions

- Settled: features add their own web parts, routes and dashboard sections. The teacher confirmed it, and the game does it today.
- Not yet confirmed: voice tracking's privacy choices. How people are told, whether there's an opt-out command, and how long sessions are kept before they're deleted.
