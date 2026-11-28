import type { Route } from "../feature";
import { dashboardPage, lockedPage, loginPage } from "../../dashboard-page";
import { adminOf, readAdminSettings } from "./admin-login";
import { html } from "./respond";

// Nothing here loads from elsewhere, so the page can't be framed or send data to another site.
const PAGE_POLICY =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

function page(body: string, status = 200) {
  return html(body, status, { "cache-control": "no-store", "content-security-policy": PAGE_POLICY });
}

// One address for three pages: locked when the admin login isn't set up, the login form, or the dashboard.
async function dashboard(request: Request) {
  const settings = readAdminSettings();
  if (!settings.ready) return page(lockedPage, 503);
  return page((await adminOf(request, false, settings)) ? dashboardPage : loginPage);
}

export const dashboardRoutes: Route[] = [{ method: "GET", path: "/dashboard", who: "anyone", handle: dashboard }];
