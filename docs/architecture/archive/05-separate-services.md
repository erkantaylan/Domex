# Separate services: a bot process and a web process

Run the bot and the website as two programs in two containers, which share only Postgres, the clips folder and a small private API on the bot.

## The idea in plain words

Today one program does two jobs: it sits in Discord and plays the game, and it runs the website.

This style splits it into two programs that run side by side and don't share a brain.

Think of a restaurant. Today the cook also serves the tables. With this style the cook stays in the kitchen and the waiter works the floor. They never read each other's minds. The waiter passes orders through a hatch, and both look at the same order book.

The kitchen is the bot. The floor is the website. The hatch is a small private API on the bot. The order book is Postgres.

The catch: anything the two used to "just know" because they were one program now has to go through the hatch or into the book.

## The shape

```mermaid
flowchart TD
  Discord["Discord"]
  Browser["Browser: players and the admin"]

  subgraph BotBox["Bot container: no public address"]
    BotMain["bot/main.ts: client, slash commands, buttons"]
    Game["bot/game.ts: game rules and running games"]
    Voice["bot/voice.ts: voice connection and player"]
    BotApi["bot/internal-api.ts: private port, needs the bot key"]
  end

  subgraph WebBox["Web container: has the public address"]
    WebMain["web/server.ts: every web route"]
    Admin["web/admin.ts and web/auth.ts"]
    Pages["web/pages: home and dashboard HTML"]
    BotClient["web/bot-client.ts: calls the bot's private API"]
  end

  Shared["shared/: db, schema, settings, clips, log helpers"]
  PG["Postgres"]
  Files["clips volume: the MP3 files"]

  Discord <--> BotMain
  BotMain --> Game
  BotMain --> Voice
  BotApi --> Voice
  BotApi --> Game
  Browser --> WebMain
  WebMain --> Admin
  WebMain --> Pages
  WebMain --> BotClient
  BotClient -->|"HTTP on the Docker network"| BotApi
  BotMain --> Shared
  Game --> Shared
  WebMain --> Shared
  Admin --> Shared
  Shared --> PG
  Voice --> Files
  Admin -->|"clip uploads"| Files
```

The rules: `bot/` and `web/` may both use `shared/`. They never import each other. The only way from the web to the bot is `web/bot-client.ts` calling `bot/internal-api.ts`.

## Folders

```text
src/
  shared/                  used by both programs, no discord.js and no Bun.serve
    db/index.ts            from src/db/index.ts
    db/schema.ts           from src/db/schema.ts
    settings.ts            from src/settings.ts: the dashboard saves, the game reads
    clips.ts               from src/clips.ts: the web saves uploads, the bot plays files
    logs.ts                from src/logs.ts: redact and captureLogs, one copy per program
    bot-api.ts             new: the shape of the private API, taken from ChatActions in chat-page.ts
    all-languages.json     from src/all-languages.json
  bot/                     the bot container
    main.ts                from src/index.ts
    game.ts                from src/game.ts, keeps the running games in memory
    easy-buttons.ts        from src/easy-buttons.ts
    voice.ts               from src/voice.ts
    chat-log.ts            addMessage and the 1000-line chat log, from chat-page.ts
    internal-api.ts        new: Bun.serve on a private port, does what ChatActions does today
  web/                     the web container
    main.ts                new: starts the server
    server.ts              the fetch handler from chat-page.ts, split by topic
    bot-client.ts          new: ChatActions, done with fetch calls to the bot
    admin.ts               from src/admin.ts
    auth.ts                from src/auth.ts
    history.ts             from src/history.ts
    pages/home-page.ts     the homePage string from chat-page.ts
    pages/dashboard-page.ts  from src/dashboard-page.ts
scripts/import-clips.ts    runs in the bot container only
```

The tests move next to their files. Most of them don't change, because `game.ts` already talks to Discord through callbacks.

## One guess, start to finish

```mermaid
sequenceDiagram
  actor Player
  participant Discord
  participant Bot as bot/main.ts
  participant Game as bot/game.ts
  participant DB as Postgres
  participant Web as Web container

  Player->>Discord: types swahili in the game channel
  Discord->>Bot: messageCreate event
  Bot->>Bot: keep the line in the chat log in memory
  Bot->>Game: handleGuess with a react callback
  Game->>Game: compare with the round's language and close the round
  Game->>DB: insert the guess
  DB-->>Game: saved
  Game-->>Bot: react with ✅
  Bot->>Discord: add ✅ to the player's message
  Game->>Bot: say the player got it, it was Swahili
  Bot->>Discord: post the announcement
  Discord-->>Player: sees ✅ and the announcement
  Note over Web: The web takes no part in a guess
  Web->>Bot: later, the admin page asks for recent messages with the bot key
  Bot-->>Web: the chat lines, including the guess
```

A guess never leaves the bot container. That's the point: the game doesn't care if the website is up.

## What it's good at

A website deploy no longer kicks the bot out of voice. Today every restart ends running games, and `closeLeftoverGames` marks them as failed.

If the website crashes, the game keeps going. If the bot crashes, the home page and past games stay up.

The program that faces the internet no longer holds the bot token. The web needs the OAuth client secret and the admin password. The bot needs the bot token. Neither needs the other's secrets.

The bot gets no public address at all. Only the web container is behind Coolify's proxy.

The wall is real. Nobody can "just import" the voice code into a route by accident, because it isn't in the same program.

Heavy pages later on, like big leaderboard queries, can't make the audio stutter, since they run in another process.

## What it costs

The shared memory is gone. Today four things live in one program's memory, and each one needs a new home.

- The chat log: the bot fills it and the admin page reads it. It moves behind the private API as `GET /messages`, or into a Postgres table. A table means saving everyone's Discord messages for good, which is a privacy choice the class should make on purpose.
- The recent log: each program now has its own. The dashboard has to ask the bot for its lines and merge them with the web's, or both write to a log table.
- The running games: they stay in the bot. Anything the web wants to show about a live game has to ask the bot, or the bot has to write it to Postgres.
- The voice connection: only the bot has it. Join, leave and play from the page become calls to the bot.

The voice page polls every 2 seconds. Each poll now becomes a call from the web to the bot. That's cheap, but it's one more thing that can time out.

There's a new failure in the middle: the web is up, the bot is down. Every live button on the page needs an honest "the bot isn't answering" message.

The private API needs its own guard: a shared bot key in the settings, and a port that only the Docker network can reach. Forget the key and anyone who can reach the port can make the bot talk.

Migrations need one owner. Today `index.ts` runs them at start. With two programs, the bot runs them and the web has to wait, or a third one-off step does it.

Clip uploads come in through the web, but the bot plays the files. Both containers need the same clips volume, and Coolify has to mount it twice.

Two containers mean two health checks, two sets of logs and two places to look when something breaks. One error can now span both logs.

The two programs must stay on the same version. If the web is newer than the bot, the private API can break. Deploy them together, from the same commit.

For a class of beginners, this is a lot of new ideas at once: two programs, a network call between your own code, a private key and a shared volume. On a shared screen, that's harder to follow than moving files into folders.

For about 5 players, it buys nothing in speed. This is about safety and clean walls, not scale.

## Fit with the roadmap

- Lesson 3, teams and a button lobby: all bot-side, so the split neither helps nor hurts. The lobby is plain Discord buttons.
- Lesson 4, public website and Discord login: a good fit. It's web-only and reads past games from Postgres. Web fixes can ship without touching the bot.
- Lesson 5, stats dashboard and leaderboards: a good fit. It's all read from Postgres, and heavy queries stay away from the audio.
- Lesson 6, admin page and tournament: the best case for it. You can redeploy the website mid-tournament and the game keeps playing. A live tournament view needs the bot to report state through the API or Postgres, which is real work.

## Moving there from today

1. Inside today's one program, route every web use of bot memory through `ChatActions`. Add `messages()` and `logs()` to it, so `chat-page.ts` and `admin.ts` stop importing `logs.ts` and the chat log directly. Run the tests. Commit.
2. Move the files into `shared/`, `bot/` and `web/` as in the tree above, still one program. Add a check that fails when `web/` imports `bot/` or the other way round. Run the tests. Commit.
3. Split the start-up into `bot/main.ts` and `web/main.ts`, plus a small file that starts both in one process. Nothing changes for players yet. Commit.
4. Write `bot/internal-api.ts`, a private Bun.serve that answers the `ChatActions` calls and checks a `BOT_API_KEY` header. Test it with a fake game and fake voice. Commit.
5. Write `web/bot-client.ts`, the same `ChatActions` done with fetch. Give it a clear error when the bot doesn't answer. Run both halves in one process, talking over localhost. Commit.
6. Merge the logs: the dashboard shows the web's own lines plus the bot's lines from the API, each marked with where it came from. Commit.
7. Give migrations one owner: the bot runs them, and the web waits until the tables are there. Commit.
8. Change `docker-compose.coolify.yml`: two services from the same image with different start commands. Mount the clips volume on both. Give only the web a domain. Give the bot token only to the bot, and the client secret and admin password only to the web. Add `BOT_API_KEY` to `.env.example` with an empty value. Commit.
9. Deploy on Coolify. Test it for real: start a game, restart the web container, and check the game keeps going. Then stop the bot and check the page says so politely.

Total effort: M. Steps 1 to 3 are the same work as the lesson 2 tidy-up. Steps 4 to 9 are the real new cost, and step 9 is where the surprises live.

## When I'd pick it

Not tonight, and not as the first tidy-up. The one-program layers from lesson 2 give most of the clarity, and keep shared memory, which is simpler to teach.

I'd pick it when restarting the website has to stop costing a game. That's most likely around lesson 6, with a tournament running while someone fixes the admin page.

I'd also pick it if the public website starts to grow, and I'd want the part that faces the internet to hold no bot token.

If the class does the lesson 2 layers first, with one interface between bot and web, this move later is mostly steps 4 to 9. That's the order I'd recommend.
