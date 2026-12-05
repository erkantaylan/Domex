import { dashboardLinks, page } from "./page";

// Shown when the admin login isn't set up.
export const lockedPage = page({
  title: "Dashboard",
  links: dashboardLinks,
  current: "/dashboard",
  body: `<h1 class="fs-2xl mb-5">Dashboard</h1>
<div class="alert theme-warning"><p>Admin login isn't set up, so the dashboard is locked.</p></div>`,
});
