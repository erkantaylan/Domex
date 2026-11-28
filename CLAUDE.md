# Language Jungle

A Discord game: the bot plays a voice clip in a voice channel, and players guess the language. It's being built live in class. The teacher drives Claude Code on a shared screen and students vote through surveys, so explain choices in plain language and keep each step small enough to follow.

## Where things stand

- Live on the server: `/game start` plays a game in voice, in normal mode (type the language, the bot reacts ✅ or ❌) or easy mode (`difficulty:easy`, 5 buttons). All clips are imported. The dashboard has the admin login, game timings, clip upload, the log and admin tokens.
- Lesson 2 plan (`docs/lessons/lesson-02-plan.md`): Parts 1–3 are done. Part 4 has been replaced by the refactor below.
- Current work: refactor `src/` into a platform with features plugged in, following `docs/architecture/06-platform-features.md` step by step. Only two features get built: `language-game` and `ping`. Voice-time tracking is just the example future feature; don't build it. Nothing changes for players, and the tests pass after every step.
- The other proposals in `docs/architecture/` (01–05) are background. 06 builds on 01, Layered MVC.

## Stack

- TypeScript, discord.js and `@discordjs/voice`.
- Bun first. If voice doesn't work on Bun, tell the class what failed and switch to Node.
- Later lessons: Postgres for data, and Docker on Coolify for hosting.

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
