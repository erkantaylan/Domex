import type { Route } from "../../../../../platform/feature";
import { json } from "../../../../../platform/web/respond";
import allLanguages from "../../../models/all-languages.json";

// Every language in the clip collection, on purpose not only the ones the game uses:
// the game keeps those hidden, so this list comes from the data file and not the database.
export const languageRoutes: Route[] = [
  { method: "GET", path: "/api/languages", who: "anyone", handle: () => json(allLanguages) },
];
