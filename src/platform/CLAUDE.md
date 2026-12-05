# platform/

The building the features live in. It owns the Discord client and command registry, the one voice connection, the web server with its route table, admin and player login, admin tokens, the database connection and migrations, and the logs. It knows no game rules.

## Imports

- `platform/` never imports `features/`. It only talks to a feature through the card the feature hands `main.ts` (`feature.ts` has the types: `Feature`, `Command`, `Button`, `Route`, `DashboardSection`).
- Features may import from here, but not every layer may: a feature's `domain/` never does, its `application/` may only use `logs/`, its `infrastructure/` only `db/` and `logs/`, and its `presentation/` anything but `db/`. See `docs/architecture/07-feature-layers.md`.
- `src/imports.test.ts` checks all of this, and `bun run check:cycles` checks that no files import each other in a circle.

## Tests

Next to the code: `web/*.test.ts`, `discord/registry.test.ts`, `voice/owner.test.ts`. Many need Postgres, so run `bun run db:up` first, then `bun run check` (typecheck, import circles, tests, migration check).

## Web pages

- The UI uses Bootstrap 6.0.0-alpha.2 from jsDelivr, with SRI hashes. The version and hashes are pinned in one file, `web/views/page.ts`, and every page is built with its `page()` helper (navbar, centred column, footer). A version bump is one edit there, plus new hashes.
- It's an alpha and newer than most training data: read the v6 docs (https://getbootstrap.com/docs/6.0/, or https://getbootstrap.com/llms-full.txt) before changing markup. v5 class names silently do nothing: colours are `.theme-*` classes (`btn-solid theme-primary`, `alert theme-danger`), responsive classes are prefixes (`md:col-6`), text colours are `fg-*`, and the spacing scale is different (`p-5` is 1rem).
- Prefer Bootstrap components and utilities to new CSS. No page loads Bootstrap's JavaScript, because every component used works without it (the home page's accordion is native `<details>`). Pass `bootstrapJs: true` to `page()` only for a component that needs it, like a dialog or drawer, and then allow the script's address in the dashboard's content policy too.
- The dashboard's content policy (`web/dashboard.ts`) allows Bootstrap's stylesheet by its exact address, and `data:` images for its small icons.
- No accent edges, ever: no coloured bar or extra border on one side of anything (list items, cards, alerts, rows, buttons), whether by a one-sided border, inset shadow or pseudo-element. Show a state with a background tint plus words or an icon, never colour alone. Full outlines, row dividers and focus rings are fine. `features/language-game/play.test.ts` checks the /play page for this.
- Known alpha.2 gap: the light select arrow only switches on under `data-bs-theme="dark"`, so `page.ts` adds it for the system's dark mode.
- To see a change, start only the web server as the tests do (never `main.ts`), with a test session, and look in a browser at 360 px and desktop widths, light and dark.

## How to add

- A platform route: add it to the list in `allRoutes` in `web/server.ts`. Each route has a `method` (`GET`, `POST` or `ANY`), an exact `path` and a `who` (`anyone`, `player`, `admin`, `admin-or-token`). The server checks `who` before `handle` runs, so the handler doesn't check again. Check the body or query string with a small Zod schema in the same file, with `safeParse`, and answer with the same status and message as before when it doesn't fit.
- A platform dashboard section: a `DashboardSection` in `web/views/sections/`, added in `web/dashboard.ts`. It has `html`, `css` and `script` strings. All scripts share one `<script>`, so names must not clash. Each section is a Bootstrap card (`<section class="card"><div class="card-body">`). Its `css` should only style that section, and stay short; shared looks stay in `web/views/page.ts`.
- A table that belongs to the whole bot: `db/schema.ts`, then `bunx drizzle-kit generate` and `bun run db:check`.

## Gotchas

- Startup order in `main.ts`: the registry checks for clashing commands and button prefixes first, then migrations, then each feature's `onStart`, then commands are registered, the bot logs in, and the web server starts once Discord is ready. Moving `onStart` before migrations, or after login, can mark a fresh game as failed.
- Voice has one owner at a time. A feature calls `claimVoice(guildId, name)` in `voice/owner.ts` and must call the release function when it's done, even when it fails. The testing page's voice buttons refuse while anyone holds voice.
- `drizzle.config.ts` lists the schema files: `platform/db/schema.ts` and `features/*/infrastructure/schema.ts`. A schema file outside that list makes drizzle think its tables should be dropped. Run `bun run db:check` after any schema change.
- Two places still know game things: the home page (`web/views/home.ts`) calls the game's routes by name and links to `/play`, and the testing page's random clip in `voice/voice.ts` reads the clips folder, `assets/`. That's a known leftover, not a pattern to copy.
- Player login can send the player back to a page: `/auth/login?next=/play`. Only a plain path on this site is accepted; anything else goes to `/`.
- Never log secrets: `logs/logs.ts` redacts settings, but don't rely on it.
- Settings from the environment: only `config.ts` reads `process.env`, through one Zod schema. A new setting goes in that schema and in `.env.example`, and a secret one in `SECRET_SETTINGS` too. It's read on every call, not once, because the tests change settings while the server runs.
