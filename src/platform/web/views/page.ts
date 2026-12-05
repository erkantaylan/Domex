// The frame every web page shares: Bootstrap, the navbar, a centred column and a footer.
// Bootstrap 6 is an alpha: read https://getbootstrap.com/docs/6.0/ before changing markup, v5 class names don't work.
// The version and its integrity hashes live only here, so moving to a new version is one edit.
// To recompute a hash: curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A

const BOOTSTRAP = "https://cdn.jsdelivr.net/npm/bootstrap@6.0.0-alpha.2/dist";
export const BOOTSTRAP_CSS_URL = `${BOOTSTRAP}/css/bootstrap.min.css`;
export const BOOTSTRAP_JS_URL = `${BOOTSTRAP}/js/bootstrap.bundle.min.js`;
const CSS_HASH = "sha384-MKn5NWVBEuQXJE7TSKSgPUmMiSCmVTfCsR+VSSeQpHnoyJQZZFn/kBn+Ht5jZDPQ";
const JS_HASH = "sha384-+PW0IDVGGwmpaBQvcXY+W0BcpHpITFB3dSfSoGvDdHtLbrLpSbpGcvtQRM/BJpz+";

export type NavLink = { href: string; label: string };

// The public pages link to each other. The dashboard's pages add their own two.
export const publicLinks: NavLink[] = [
  { href: "/", label: "Home" },
  { href: "/play", label: "Play" },
];
export const dashboardLinks: NavLink[] = [...publicLinks, { href: "/dashboard", label: "Dashboard" }];
export const adminLinks: NavLink[] = [...dashboardLinks, { href: "/dashboard/testing", label: "Testing" }];

// The little Bootstrap doesn't do. The owner's rule: no accent edges, so states are a background tint plus words.
const sharedCss = `  .alert:empty { display: none; }
  /* Bootstrap 6.0.0-alpha.2 swaps in the light select arrow only under data-bs-theme="dark", not when following the system. */
  @media (prefers-color-scheme: dark) { :root:not([data-bs-theme="light"]) select.form-control { background-image: var(--bs-control-select-bg-dark); } }`;

type PageOptions = {
  title: string;
  links: NavLink[];
  // The link to mark as the current page.
  current?: string;
  // The page's own CSS, after the shared rules. Keep it short: Bootstrap's classes come first.
  css?: string;
  body: string;
  script?: string;
  // Only for pages that use a Bootstrap component driven by JavaScript (dialog, drawer, menu and so on).
  bootstrapJs?: boolean;
  // Wider column, for the testing page's chat.
  wide?: boolean;
};

function navbar(links: NavLink[], current?: string) {
  const items = links
    .map(({ href, label }) => {
      const here = href === current;
      return `<li class="nav-item"><a class="nav-link${here ? " active" : ""}" href="${href}"${here ? ' aria-current="page"' : ""}>${label}</a></li>`;
    })
    .join("");
  return `<nav class="navbar navbar-expand bg-1" aria-label="Site">
  <div class="container flex-wrap gap-2">
    <a class="navbar-brand fw-semibold" href="/">Language Jungle</a>
    <ul class="navbar-nav flex-wrap theme-primary">${items}</ul>
  </div>
</nav>`;
}

export function page(options: PageOptions) {
  const column = options.wide ? "col-12" : "col-12 lg:col-8";
  const js = options.bootstrapJs
    ? `\n<script type="module" src="${BOOTSTRAP_JS_URL}" integrity="${JS_HASH}" crossorigin="anonymous"></script>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${options.title}</title>
<link href="${BOOTSTRAP_CSS_URL}" rel="stylesheet" integrity="${CSS_HASH}" crossorigin="anonymous">
<style>
${sharedCss}
${options.css ?? ""}
</style>
</head>
<body>
${navbar(options.links, options.current)}
<div class="container py-9">
<div class="row justify-content-center">
<main class="${column}">
${options.body}
</main>
</div>
</div>
<footer class="container pb-9 fs-sm fg-3 text-center"><a class="fg-3" href="https://github.com/erkantaylan/Domex" target="_blank" rel="noopener">Source on GitHub</a></footer>${js}
${options.script ? `<script>\n${options.script}\n</script>\n` : ""}</body>
</html>`;
}
