import { head } from "./frame";

// Shown when the admin login isn't set up.
export const lockedPage = `${head("Dashboard")}<h1>Dashboard</h1>
<p>Admin login isn't set up, so the dashboard is locked.</p>
</html>`;
