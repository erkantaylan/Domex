# features/ping/

Owns `/ping` only, to prove the bot is awake. It's one file, `index.ts`: it has no rules or data, so it has none of the four layers (`domain/`, `application/`, `infrastructure/`, `presentation/`) and no tests.

It may import `platform/feature` and discord.js, and another feature only through that feature's `index.ts`. Copy it as the smallest example of a feature card. When a feature grows rules or data, give it the layers the language game has, and only the ones it needs.
