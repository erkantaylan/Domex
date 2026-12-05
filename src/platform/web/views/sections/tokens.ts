import type { DashboardSection } from "../../../feature";

// Making, listing and revoking admin tokens.
export const tokensSection: DashboardSection = {
  css: `  #copyStatus:empty { display: none; }`,
  html: `<section id="tokensSection" class="card">
<div class="card-body">
  <h2 class="fs-xl mb-0">Tokens</h2>
  <p class="fg-2 mb-0">A token lets an agent use the admin API for 7 days: game timings, the log and clips. It can't make tokens, post as the bot or use voice.</p>
  <form id="tokenForm" class="d-flex flex-wrap gap-2" novalidate>
    <input id="tokenName" class="form-control flex-grow-1 w-auto min-w-0" maxlength="40" autocomplete="off" placeholder="Name, like my laptop agent" aria-label="Token name">
    <button id="makeToken" class="btn-solid theme-primary">Make a token</button>
  </form>
  <p id="tokenError" class="alert theme-danger mb-0" role="alert"></p>
  <div id="newToken" class="alert theme-warning flex-column align-items-stretch gap-2" hidden>
    <label for="newTokenValue">Your new token. It won't be shown again, so copy it now.</label>
    <div class="d-flex gap-2">
      <input id="newTokenValue" class="form-control flex-grow-1 w-auto min-w-0" type="password" readonly autocomplete="off">
      <button type="button" id="copyToken" class="btn-solid theme-primary">Copy</button>
    </div>
    <p id="copyStatus" class="fw-semibold mb-0" role="status"></p>
  </div>
  <ul id="tokenList" class="list-group mb-0"></ul>
</div>
</section>`,
  script: `  const tokenForm = document.getElementById("tokenForm");
  const tokenName = document.getElementById("tokenName");
  const makeToken = document.getElementById("makeToken");
  const tokenError = document.getElementById("tokenError");
  const newToken = document.getElementById("newToken");
  const newTokenValue = document.getElementById("newTokenValue");
  const copyStatus = document.getElementById("copyStatus");
  const tokenList = document.getElementById("tokenList");

  // Describes one token in plain words: when it was made, last used and ends.
  function tokenLine(token) {
    const made = "Made " + new Date(token.createdAt).toLocaleString();
    const used = "last used " + (token.lastUsedAt ? new Date(token.lastUsedAt).toLocaleString() : "never");
    if (token.status === "revoked") return made + ", " + used + ". Revoked.";
    if (token.status === "expired") return made + ", " + used + ". Expired.";
    return made + ", " + used + ", ends " + new Date(token.expiresAt).toLocaleString() + ".";
  }

  async function loadTokens() {
    const response = await fetch("/api/admin/tokens").catch(() => null);
    if (response?.status === 401) return loggedOut();
    if (!response?.ok) {
      tokenError.textContent = "Couldn't load the tokens. Reload the page to try again.";
      return;
    }
    const { tokens } = await response.json();
    if (tokens.length === 0) {
      const empty = document.createElement("li");
      empty.className = "list-group-item fg-3";
      empty.textContent = "No tokens yet.";
      tokenList.replaceChildren(empty);
      return;
    }
    tokenList.replaceChildren(...tokens.map((token) => {
      const row = document.createElement("li");
      row.className = "list-group-item d-flex align-items-center justify-content-between gap-3";
      const text = document.createElement("div");
      text.className = "min-w-0 text-break";
      const name = document.createElement("strong");
      name.className = "d-block";
      name.textContent = token.name;
      const line = document.createElement("span");
      line.className = "d-block fs-sm fg-3";
      line.textContent = tokenLine(token);
      text.append(name, line);
      row.append(text);
      if (token.status === "active") {
        const revoke = document.createElement("button");
        revoke.type = "button";
        revoke.className = "btn-outline theme-danger btn-sm";
        revoke.textContent = "Revoke";
        revoke.addEventListener("click", () => revokeToken(token.id, revoke));
        row.append(revoke);
      }
      return row;
    }));
  }

  async function revokeToken(id, button) {
    button.disabled = true;
    tokenError.textContent = "";
    const response = await fetch("/api/admin/tokens/revoke", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    button.disabled = false;
    if (response?.status === 401) return loggedOut();
    if (response?.status === 404) {
      const body = await response.json().catch(() => ({}));
      tokenError.textContent = body.error ?? "That token wasn't found.";
    } else if (!response?.ok) {
      tokenError.textContent = "Couldn't revoke the token. Please try again.";
      return;
    }
    loadTokens();
    loadLogs();
  }

  tokenForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    tokenError.textContent = "";
    makeToken.disabled = true;
    const response = await fetch("/api/admin/tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: tokenName.value.trim() }),
    }).catch(() => null);
    makeToken.disabled = false;
    if (response?.status === 401) return loggedOut();
    if (response?.status === 400) {
      const body = await response.json().catch(() => ({}));
      tokenError.textContent = body.error ?? "That name wasn't accepted.";
      return;
    }
    if (!response?.ok) {
      tokenError.textContent = "Couldn't make a token. Please try again.";
      return;
    }
    const made = await response.json();
    newTokenValue.value = made.token;
    copyStatus.textContent = "";
    newToken.hidden = false;
    tokenName.value = "";
    loadTokens();
    loadLogs();
  });

  document.getElementById("copyToken").addEventListener("click", async () => {
    if (!navigator.clipboard) {
      copyStatus.textContent = "Copying needs https. Open the dashboard through its https address and make a new token.";
      return;
    }
    const copied = await navigator.clipboard.writeText(newTokenValue.value).then(() => true, () => false);
    copyStatus.textContent = copied ? "Copied." : "Couldn't copy. Please try again.";
  });

  loadTokens();`,
};
