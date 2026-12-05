import { expect, test } from "bun:test";
import { answer } from "../../../../platform/web/server";
import { languageRoutes } from "./controllers/languages";

// Moved from platform/web/testing-page.test.ts, where the public page is checked.
test("the languages list is public", async () => {
  expect((await answer(languageRoutes, new Request("http://127.0.0.1/api/languages"))).status).toBe(200);
});
