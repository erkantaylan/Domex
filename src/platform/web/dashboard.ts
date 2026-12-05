import type { Feature, Route } from "../feature";
import { adminOf, readAdminSettings } from "./admin-login";
import { html } from "./respond";
import { framePage } from "./views/frame";
import { lockedPage } from "./views/locked";
import { loginPage } from "./views/login";
import { BOOTSTRAP_CSS_URL } from "./views/page";
import { logsSection } from "./views/sections/logs";
import { tokensSection } from "./views/sections/tokens";

// Nothing loads from elsewhere except Bootstrap's stylesheet, by its exact address, so the page can't
// be framed or send data to another site. Bootstrap draws a few small icons, like the select arrow, as data: images.
const PAGE_POLICY = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' ${BOOTSTRAP_CSS_URL}; img-src data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;

function page(body: string, status = 200) {
  return html(body, status, { "cache-control": "no-store", "content-security-policy": PAGE_POLICY });
}

// Every feature's sections first, then the platform's own: tokens and the log.
export function dashboardRoutes(features: Feature[]): Route[] {
  const dashboardPage = framePage([...features.flatMap((feature) => feature.sections ?? []), tokensSection, logsSection]);

  // One address for three pages: locked when the admin login isn't set up, the login form, or the dashboard.
  async function dashboard(request: Request) {
    const settings = readAdminSettings();
    if (!settings.ready) return page(lockedPage, 503);
    return page((await adminOf(request, false, settings)) ? dashboardPage : loginPage);
  }

  return [{ method: "GET", path: "/dashboard", who: "anyone", handle: dashboard }];
}
