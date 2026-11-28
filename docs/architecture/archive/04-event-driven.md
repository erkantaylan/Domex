# Event-driven modular monolith

The game says what happened as named events on an in-process bus, and the Discord side, the database recorder, the log and a live dashboard each listen for the events they care about, all inside the same one program.

## The idea in plain words

Today the game rules hold a list of people to call. When someone guesses right, `game.ts` saves the guess, then reacts on Discord, then posts the announcement. It has to know who needs to hear about it.

In this style the game only says what happened, out loud, once: "Ana guessed Swahili in round 2, and it was right." It doesn't care who is listening.

Think of a train station announcement. The announcer says "the 9:15 to Leeds leaves from platform 4". The announcer doesn't phone each passenger. The café, the cleaners and the people waiting each hear it and do their own job. A new listener can start paying attention without the announcer changing a word.

The listeners here are the Discord presenter, the database recorder, the log and the live dashboard. It's still one program on one server. Nothing goes over a network between them.

One honest catch up front: not everything is an announcement. "Play this clip and tell me when it's done" and "post these buttons and give me the message back" are questions with answers. Those stay as normal function calls.

## The shape

```mermaid
flowchart TD
    main["index.ts: wiring at start-up"]
    bot["discord: client, commands, buttons"]
    game["game: rules, rounds, scores"]
    bus["events: the bus and the event types"]
    presenter["discord/presenter: messages, reactions, buttons"]
    voice["discord/voice"]
    recorder["recorder: saves games, rounds and guesses"]
    logsub["logs: log listener"]
    live["web/live: WebSocket to the dashboard"]
    web["web: routes, login, admin API, pages"]
    db["db: schema and connection"]

    main --> bot
    main --> web
    main --> bus
    bot -->|"calls: start, guess, pick, stop"| game
    game -->|"emits events"| bus
    game -->|"asks: play clip, show buttons"| voice
    bus -->|"delivers"| presenter
    bus -->|"delivers"| recorder
    bus -->|"delivers"| logsub
    bus -->|"delivers"| live
    recorder --> db
    game -->|"reads clips and settings, gets new ids"| db
    web --> db
    web -->|"reads recent events"| live
```

The rules about who may use whom:

- `game/` imports `events/` and `db/`, and nothing from `discord/` or `web/`.
- `discord/` and `web/` never import each other. Anything the bot does that the website needs to see goes through the bus.
- Listeners never call each other. If the recorder and the presenter need to agree on something, it goes in the event.
- Only `index.ts` connects listeners to the bus, so there's one place to read to see who hears what.

## Folders

```text
src/
  index.ts                 wiring only: make the bus, add the listeners, start the bot and the web server
  events/
    bus.ts                 new: subscribe and emit, with each listener's errors kept apart
    game-events.ts         new: GameStarted, RoundStarted, GuessMade, RoundEnded, GameEnded
    bus.test.ts            new
  game/
    game.ts                from game.ts: emits events instead of calling say and react
    game-store.ts          from game.ts: pickClips, languagesWithClips, inserting game and round rows for their ids
    settings.ts            from settings.ts
    clips.ts               from clips.ts
    game.test.ts           from game.test.ts: checks the events, not the chat text
    easy-mode.test.ts      from easy-mode.test.ts
    clips.test.ts          from clips.test.ts
  discord/
    client.ts              from index.ts: the client, logging in, registering commands
    commands.ts            from index.ts: handleGameCommand, handleEasyButton
    presenter.ts           new: listens to events and writes the chat messages and reactions
    easy-buttons.ts        from easy-buttons.ts
    voice.ts               from voice.ts
  recorder/
    recorder.ts            new: listens to events and saves guesses, round ends and game ends
    history.ts             from history.ts
  logs/
    logs.ts                from logs.ts
    log-listener.ts        new: one log line per game event
  web/
    server.ts              from chat-page.ts: Bun.serve and the route table
    routes/
      voice.ts             from chat-page.ts
      chat.ts              from chat-page.ts: /api/send, /api/channels, /api/messages
      languages.ts         from chat-page.ts
    chat-log.ts            from chat-page.ts: addMessage and the in-memory chat lines
    live.ts                new: listens to events and pushes them to open dashboards over a WebSocket
    admin.ts               from admin.ts
    auth.ts                from auth.ts
    pages/
      dashboard-page.ts    from dashboard-page.ts
      chat-pages.ts        from chat-page.ts: homePage and testingPage
  db/
    schema.ts
    index.ts
  all-languages.json
```

## One guess, start to finish

A player types "swahili" in normal mode, and it's right.

```mermaid
sequenceDiagram
    participant P as Player
    participant D as Discord
    participant C as discord client
    participant G as game
    participant B as Event bus
    participant R as recorder
    participant Pr as presenter
    participant L as log listener
    participant W as web live

    P->>D: types swahili
    D->>C: MessageCreate
    C->>G: handleGuess with guild, channel, user, text, message id
    G->>G: answers open? normalise and compare
    G->>G: close the round and add a point, before any waiting
    G->>B: emit GuessMade, correct is true
    B->>R: GuessMade
    R->>R: insert into guesses
    B->>Pr: GuessMade
    Pr->>D: react ✅ on the message id
    B->>L: GuessMade
    B->>W: GuessMade
    W-->>W: push to open dashboards
    G->>B: emit RoundEnded, outcome correct, winner Ana
    B->>R: RoundEnded
    R->>R: set the round's endedAt
    B->>Pr: RoundEnded
    Pr->>D: Ana got it! It was Swahili.
    D-->>P: sees the tick and the message
```

The game still decides everything that matters for fairness in one step with no waiting: is the round open, is it right, close the round. Only the side effects move out.

## What it's good at

- Adding a new reaction to the game is adding a listener. The live dashboard, a stats counter and a tournament bracket can all appear without touching `game.ts`.
- The game stops writing chat text. Wording lives in the presenter, so changing "got it!" never risks the game rules.
- Tests get easier to read. A test plays a game and checks the list of events: GameStarted, RoundStarted, GuessMade, RoundEnded. No need to compare chat strings.
- The bot and the website stop reaching into each other. The website learns about games by listening, not by importing the bot's memory.
- The log becomes a clean story of the game, one line per event, instead of scattered `console.log` calls.
- A live dashboard is nearly free. Bun.serve already supports WebSockets, and `live.ts` just forwards events.
- It stays one process, so it keeps Docker on Coolify, shared memory and one deploy, exactly as today.

## What it costs

- The flow becomes harder to follow. In `game.ts` today you can read "save, react, announce" top to bottom. With events you read "emit GuessMade", then go and find every listener. For beginners watching a shared screen, that's a real cost.
- Order matters and is easy to get wrong. Today the rule is "only a guess that was saved gets a reaction". With a bus, the recorder must run first and its failure must stop the reaction. So the bus needs two kinds of listener: ones that must finish, and ones whose errors are only logged. That's more rules to teach.
- The game still needs the database. It needs the round's id before it can post buttons, because the button ids carry it. So inserting game and round rows stays near the game, and only the rest moves to the recorder. Database writes end up in two places.
- Not everything fits. Playing a clip, showing buttons and checking who's in voice are questions with answers. They stay as callbacks, so you have both events and callbacks. Two ways of talking is more to learn than one.
- Events are a contract. Once the dashboard reads `GuessMade`, renaming a field means updating every listener. TypeScript helps, but only if the event types are one shared union.
- Errors get quieter. A listener that throws is caught and logged, so a broken presenter can leave a game running with nobody told. You have to watch the log.
- It doesn't help with what crashes on restart. Running games are still in memory, so a restart still ends them.
- It's more machinery than the project needs tonight. Five students, one server, one game at a time.

## Fit with the roadmap

- Lesson 3, teams and lobby: good. Add TeamJoined and LobbyClosed events, and the presenter updates the lobby message. The lobby buttons are still input, so they stay as commands into the game.
- Lesson 4, website and past games: neutral. Past games come from the database through `history.ts`. Events don't help or hurt.
- Lesson 5, stats and leaderboards: strong. A live leaderboard is a listener plus the WebSocket. Stats still come from the database, which the recorder fills.
- Lesson 6, admin and tournament: strong. A tournament listener hears GameEnded and moves the bracket on, with no change to the game rules. The admin page can watch the live feed.

## Moving there from today

1. Add `events/bus.ts` and `events/game-events.ts` with a test: two listeners both get an event, and one that throws doesn't stop the other. Nothing uses it yet.
2. Make `startGame` take a bus. Emit the five events next to the code that's there now, without removing anything. Add one test that collects the events of a full game.
3. Add the log listener and remove the `console.log` lines about games starting and ending from `game.ts`. Check the dashboard's recent log still shows them.
4. Pass the message id with each guess. Move the ✅ and ❌ reactions into `discord/presenter.ts`, listening to GuessMade. Remove `react` from `handleGuess`. Play one game in voice.
5. Move the chat messages one at a time into the presenter: "got it", "time's up", the countdown, the scoreboard. Remove `say` from `GameTable` when the last one is gone. Update the tests to check events.
6. Add `recorder/recorder.ts` as a must-finish listener. Move the guess inserts and the end-of-round and end-of-game updates into it. Keep the game and round inserts in `game-store.ts` because the game needs their ids. Run the tests.
7. Move the files into the folders above, one folder per commit. Run the tests after each.
8. Split `chat-page.ts` into `web/server.ts`, `web/routes/` and `web/chat-log.ts`. Feed the chat log from a bot event so `discord/` stops importing `web/`.
9. Add `web/live.ts` with a WebSocket route behind the admin check. Show the events live on the dashboard.
10. Add a check that fails when `game/` imports from `discord/` or `web/`, or when `discord/` and `web/` import each other.

Total effort: L. Steps 1 to 7 are about one lesson. Steps 8 to 10 overlap with what Part 4 already plans.

## When I'd pick it

I'd pick it when several new things need to react to the same game moments, which is lessons 5 and 6: the live leaderboard, the stats and the tournament.

I wouldn't start with it. Tonight, the plain layers from Part 4 give most of the tidiness with far less to explain. I'd do Part 4 first, and add the bus later as one more layer, when the live dashboard gives the class a real reason to want it.

If I had to choose one piece now, it would be step 4: moving the reactions to a listener. It's small, it shows the idea, and it's easy to undo.
