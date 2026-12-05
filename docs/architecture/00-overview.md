# Ways to organize Language Jungle

**What the code looks like now:** two pages describe it. [06, Platform + features](06-platform-features.md) is the outer shape: a shared `src/platform/` and one folder per feature, each plugged in through the card in its `index.ts`. [07, four layers inside a feature](07-feature-layers.md) is the inside of a feature: `domain/`, `application/`, `infrastructure/` and `presentation/`. 07 replaced the Layered MVC (`models/`, `discord/`, `web/`) that 06 first put inside each feature. The rest of this page is the comparison written before lesson 3, kept as it was, with 06 and 07 added at the end of the table.

## Why now

After two lessons the bot works, but the code is starting to fight back.

All of it sits flat in `src/`: the game rules, the Discord client, voice, the web server, login, the admin API, the pages and the tests, side by side in about twenty files.

`chat-page.ts` is the clearest warning sign. It's 539 lines, and its one `fetch` handler has a complexity of 35. That means one function decides every web route with a long chain of ifs, so it's hard to read on a shared screen and easy to break.

The rest of the roadmap adds teams, a public website, stats, leaderboards and a tournament. If we keep adding to a flat folder, every lesson gets slower than the one before.

So before lesson 3, we pick a shape. Below are five ways to do it, what each costs, and the one I'd pick.

## The five styles side by side

| Style | The idea in one line | Effort to move there | Fit for a class of beginners | Fit for the roadmap | Biggest risk |
|---|---|---|---|---|---|
| [Layered MVC](archive/01-layered.md) | Game rules and data in `models/`, with two front doors (`discord/`, `web/`) that each have their own controllers and views, and a test that checks who may import whom. | M, at the top end | Strong. Two questions tell you where code goes: model, controller or view, and Discord or web. The game pushing updates to views needs explaining. | Good for every lesson. Teams go in `models/` and `discord/`, pages in `web/views/`. | `models/` turns into a junk drawer, the bot-to-web interface keeps growing, and `game.ts` keeps writing Discord text until that's moved into views. |
| [Hexagonal](archive/02-hexagonal.md) | The game rules sit in the middle and plug into Discord, Postgres and test fakes through small interfaces called ports. | M | Mixed. "Where is a guess saved?" becomes three files instead of one. | Strong for teams and the tournament rules, weak for stats and admin pages. | Ports designed too early get reshaped later, and fakes can pass tests that Postgres would fail. |
| [Vertical slices](archive/03-vertical-slices.md) | One folder per feature, holding its command, routes, page, queries and tests. | M | Good for showing one feature at a time, confusing when code is copied on purpose. | Good for the website half (login, stats, admin), weak for the game half. | The shared game engine becomes a second big kernel that every slice depends on. |
| [Event-driven](archive/04-event-driven.md) | The game announces what happened on a bus, and Discord, the database, the log and a live dashboard each listen. | L | Weak at first. You read "emit GuessMade" and then hunt for every listener. | Strong for lessons 5 and 6: live leaderboards and the tournament bracket. | Order and errors get subtle: a guess must be saved before it gets a ✅, and a broken listener fails quietly. |
| [Separate services](archive/05-separate-services.md) | The bot and the website run as two programs in two containers, sharing Postgres, the clips folder and a private API. | L from today, M once layers exist | Weak. Two programs, a network call, a private key and a shared volume, all at once. | Best for lesson 6: you can redeploy the website mid-tournament without ending a game. | Shared memory is gone, so the chat log, logs and voice controls all need a new home, and the web can be up while the bot is down. |
| [Platform + features](06-platform-features.md) | A shared `platform/` (Discord registry, voice, web, db, logs) that knows no game rules, and one folder per feature with its own small Layered MVC. The game and `/ping` are the first two features. | L, at the low end | Good once the building-and-shops idea lands. Inside a feature it's 01's questions, plus one more: platform or feature? | Strong. Game work stays in `features/language-game/`, and new things like voice-time tracking get their own folder. | A plugin contract shaped by only two features is guesswork, and features that want to share data have no easy path. |
| [Four layers inside a feature](07-feature-layers.md) | Inside each feature of 06: `domain/` (the rules), `application/` (one action per function, talking to the outside only through ports), `infrastructure/` (SQL and files) and `presentation/` (Discord and web), with every arrow pointing inwards. Built, on top of 06. | Done | Mixed. Each file answers one question, but there are more files and more hops, and the wiring in `index.ts` (who makes what) is one more idea. | Good. The rules are tested in milliseconds with no database, and features can now share through each other's `index.ts`, which was 06's open problem. | Ports shaped by today's code will change, and fakes can pass where Postgres would fail, so the Postgres tests stay. |

## What every style has in common

Some work is the same whichever style we pick:

- The big `fetch` handler in `chat-page.ts` gets split into small route files. No style does that for free.
- `game.ts` already talks to Discord only through callbacks like `table.say` and `react`. Every style keeps that, and it's why the tests can run without Discord.
- The design rules from `CLAUDE.md` don't change: audio stays as files, every game, round and guess is saved, and roles live in the database.
- A small test that checks imports turns the folder rules into a red test instead of a code review argument.

## How they fit together

These aren't five rival camps. Most of them build on the first one.

```mermaid
flowchart TD
  today["Today: flat src/, one program, one big fetch handler"]
  layered["Layered MVC: models/, discord/ and web/ with controllers and views"]
  slices["Vertical slices: one folder per feature"]
  hex["Hexagonal: ports around the game core"]
  events["Event-driven: a bus inside models/"]
  services["Separate services: bot and web as two programs"]
  platform["Platform + features: a shared platform, Layered MVC inside each feature"]
  layers["Four layers inside a feature: domain, application, infrastructure, presentation"]
  today -->|"lesson 2 Part 4"| layered
  today -.->|"the other first move, pick one"| slices
  layered -->|"add ports to models/ when teams arrive"| hex
  layered -->|"add a bus when the live dashboard arrives"| events
  hex -->|"events are one more port"| events
  layered -->|"discord/ and web/ become two containers"| services
  slices -.->|"can live inside web/"| layered
  layered -->|"the teacher's choice: layers inside each feature"| platform
  platform -->|"the inside of each feature, with ports from hexagonal"| layers
```

The solid arrows are moves that stack: each one keeps what the step before it did.

Layered and vertical slices are the two different first moves, so the class has to pick one of them. But slices can still be used on a small scale: inside `web/controllers/` and `web/views/` it's natural to group by feature.

Hexagonal and event-driven combine well. A bus is just one more way for the core to talk to the outside.

Separate services only makes sense after layers. Once `discord/` and `web/` talk through one interface, splitting them into two programs means swapping that interface for an HTTP call.

## My recommendation

The teacher chose Platform + features (06), which builds on Layered MVC (01): the same models, controllers and views, but inside each feature, on a shared platform that knows no game rules. Hexagonal only around the game core later, and events and a second container only when a lesson gives us a real reason for them.

Later on, that hexagonal step came in a different form: 07 replaced the Layered MVC inside each feature with four layers, and the game's ports live in `application/ports.ts`. The order below is the plan as it was written before that.

The order I'd do it in:

1. Lesson 2 Part 4: do the layered move as the plan says, with MVC names and one change. The chat log goes in `models/`, not the web side, so `discord/` never has to import `web/`. Split `chat-page.ts` into web controllers by topic and the page strings into `web/views/`. Add the import-rule test. Moving the bot's wording out of `game.ts` into Discord views can wait for lesson 3.
2. Lesson 3, teams: put ports around the game core only. Start with the ones that make tests fast: `Clock` and `Log`, then `GameStore`. Then team scoring and the 30-second timer can be tested in milliseconds, with no Postgres and no real waiting.
3. Lessons 4 and 5, website and stats: keep plain layers. Pages and stats queries read Postgres directly. Group controllers and views by feature inside `web/`, which is the useful part of vertical slices.
4. Lesson 5 or 6, live leaderboard: add the event bus inside `models/`. The first thing to move onto it is the ✅ and ❌ reactions, because it's small and easy to undo.
5. Lesson 6, tournament: split into two containers only if a website restart has really cost us a game by then.

What I would NOT do yet, and why:

- No full hexagon across the whole app. Login, admin and stats are mostly reading and writing rows, and a port in front of every query adds files without adding safety.
- No vertical slices as the main shape. The game engine is shared by normal mode, easy mode and soon teams, so it wouldn't really split, and it would replace the Part 4 plan halfway through the course.
- No event bus tonight. Right now one game talks to one Discord channel. A bus would make the flow harder to follow on a shared screen, and it would buy almost nothing until something new needs to listen.
- No second container yet. It removes the shared memory the bot and website lean on today, adds a private API and a key to guard, and gains nothing in speed for about 5 players.

## The proposals

- [01: Layered MVC (models / discord / web)](archive/01-layered.md)
- [02: Hexagonal (ports and adapters)](archive/02-hexagonal.md)
- [03: Vertical slices (feature folders)](archive/03-vertical-slices.md)
- [04: Event-driven modular monolith](archive/04-event-driven.md)
- [05: Separate services: a bot process and a web process](archive/05-separate-services.md)
- [06: Platform + features (Layered MVC inside each feature)](06-platform-features.md): current for the outer shape
- [07: Four layers inside a feature](07-feature-layers.md): current for the inside of a feature
