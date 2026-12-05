# Language Jungle

A Discord game: the bot plays a voice clip in a voice channel, and players guess the language. It's being built live in class. The teacher drives Claude Code on a shared screen and students vote through surveys, so explain choices in plain language and keep each step small enough to follow.

## Where things stand

- Live on the server: `/game start` plays a game in voice, in normal mode (type the language, the bot reacts ✅ or ❌) or easy mode (`difficulty:easy`, 5 buttons). All clips are imported. The dashboard has the admin login, game timings, clip upload, the log and admin tokens.
- Web solo game: logged-in players can play 10 clips alone at `/play` (linked from the home page), with 5 buttons per clip and 30 seconds each, a Play/Pause button and a Quit game button. It's saved like other games and shows under My games. It came with migration `drizzle/0005_web_solo_game.sql`: games get a `played_on` column (`discord` or `web`), and `guild_id` and `channel_id` may be empty. It still needs a try in a real browser with sound, and a deploy.
- Lesson 2 plan (`docs/lessons/lesson-02-plan.md`): Parts 1–3 are done. Part 4 was replaced by the refactor to platform + features (`docs/architecture/06-platform-features.md`), which is done. After that, the inside of each feature was split into four layers (`docs/architecture/07-feature-layers.md`), which is done too. Nothing changed for players.
- How the code is laid out: `src/main.ts` starts the bot and lists the features. `src/platform/` is the shared part: Discord client and registry, voice with one owner, web server and logins, database, logs. `src/features/language-game/` and `src/features/ping/` plug in through a card in their `index.ts`. Inside the game there are four layers (`docs/architecture/07-feature-layers.md`): `domain/` (the rules, plain TypeScript), `application/` (one action per function, talking only to the ports in `application/ports.ts`), `infrastructure/` (the schema and the Postgres and file adapters, the only place with SQL) and `presentation/` (`discord/` and `web/`, controllers and views). `index.ts` is also the wiring: it hands the real adapters to the actions and controllers. A feature imports another feature only through its `index.ts`. Ping has no layers: it's one file. Each folder has a short `CLAUDE.md` with its rules; `src/imports.test.ts` checks who may import whom.
- Checks: run `bun run db:up` first (the tests need Postgres), then `bun run check`: typecheck, a check that no files import each other in a circle (`check:cycles`, dependency-cruiser, set up in `.dependency-cruiser.cjs`), tests (the import rules among them, alone with `bun run check:imports`), and a check that the schema needs no new migration. The `domain/` and `application/` tests need no database (`bun test src/features/language-game/domain src/features/language-game/application`). The typecheck is stricter than `strict` (see `tsconfig.json`): handle the missing case, such as an empty list or a row that wasn't found, instead of silencing it with `!`, `as` or `any`.
- Input from outside is checked with Zod where it comes in: each web controller has a small schema for its request body or query string, next to the code that uses it (no shared file of schemas), and `src/platform/config.ts` is the only place that reads `process.env`. Zod's string `.max()` counts characters as people see them, so length limits use `.refine((text) => text.length <= n)` to count the way the rest of the code does.
- Still to do by hand: nothing has been tried on the test server since the move to four layers, so the tests are all that has checked it. On the test server, try `/ping`, one normal and one easy game, each dashboard section, and a whole game at `/play` with sound, including the Quit game button. Then deploy to Coolify (the Dockerfile starts `src/main.ts`) and play a quick game on the real server. It isn't deployed yet.
- Voice-time tracking is only the example future feature in 06; don't build it until the class asks. The other proposals, in `docs/architecture/archive/` (01–05), are background. 06 builds on 01, Layered MVC, and 07 replaces the Layered MVC inside each feature with four layers.

## Stack

- TypeScript, discord.js and `@discordjs/voice`.
- Bun first. If voice doesn't work on Bun, tell the class what failed and switch to Node.
- Later lessons: Postgres for data, and Docker on Coolify for hosting.
- Web pages: Bootstrap 6.0.0-alpha.2 from jsDelivr, pinned with SRI in `src/platform/web/views/page.ts`. No build step and no frontend framework; see `src/platform/CLAUDE.md` before changing markup.

## Roadmap

1. **The bot wakes up and speaks:** done.
2. **A real game that remembers:** full singleplayer game with lives, rounds and a 30-second timer, plus Postgres, all clips imported and every guess saved.
3. **Teams and going live:** two-team games with a button lobby, deployed to the server.
4. **The website and Discord login:** a public home page, and players log in to see their own past games.
5. **The dashboard:** stats, mix-ups between languages, and leaderboards.
6. **Tournament night:** an admin page for clips and roles, backups, and a final tournament.

Lessons can split or merge as the class goes.

## Design rules

- Audio stays as files on the server. The database records where each clip is and which language it belongs to.
- Save every game, round and guess, so the dashboard can answer questions later.
- Keep roles in the database, never as user IDs in the code. The dashboard admin is the one exception, as the teacher decided: a single username and password from environment settings.
- Never add a command that runs code from chat.

## Audio

The clips are in `~/Downloads/Language Jungle-20261031T153043Z-1-001.zip` (686 MB). Inside it, `Language Jungle/Speech/<Language>/` holds the MP3s, about 1,400 clips across 168 languages.

- All clips are on the server already. Locally, `assets/` only needs a handful for testing.
- Never commit audio, or anything else from the zip. Add `assets/` to `.gitignore`.
- Don't play the theme song or other audio publicly until the teacher confirms the rights.

## Secrets and the shared screen

- The teacher pastes the bot token into `.env` off-screen. Never open, print or log `.env`.
- Use `.env.example` to show which settings exist, with empty values.
- Stop and tell the teacher if the bot token ever appears on screen, so it can be reset.
- Dashboard admin tokens (`lj_…`) are different: the teacher may paste one in the chat on screen, and revokes it on the dashboard afterwards.
