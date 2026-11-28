import type { Route } from "../../feature";
import { html } from "../respond";
import { homePage } from "../views/home";

// The public page, whatever the method.
export const homeRoutes: Route[] = [{ method: "ANY", path: "/", who: "anyone", handle: () => html(homePage) }];
