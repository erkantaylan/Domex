import { page, publicLinks } from "./page";

// The public page: anyone can see the languages and log in to see their own games.
// It still shows the game's parts by their addresses, /api/languages, /api/history and /play, without
// importing the game. Building it from parts, like the dashboard, can come with the public website.

// The open and close arrow of an accordion item, as in Bootstrap's docs.
const accordionIcon = `<svg class="accordion-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 5 6 6 6-6"/></svg>`;

export const homePage = page({
  title: "Language Jungle",
  links: publicLinks,
  current: "/",
  // Both lists scroll by themselves, so a long one doesn't push the other section off the screen.
  css: `  #languageList { columns: 10rem; column-gap: 1.5rem; max-height: 40vh; overflow-wrap: anywhere; }
  #gamesList { max-height: 60vh; overflow-wrap: anywhere; }`,
  body: `<h1 class="fs-3xl mb-3">Language Jungle</h1>
<p class="fs-lg fg-2 mb-7">Hear a clip, guess the language. Play on the website, or with friends on Discord.</p>
<section class="card mb-7" aria-label="Your account">
  <div class="card-body">
    <div id="account" class="d-flex flex-wrap align-items-center gap-3">
      <span id="accountName" class="flex-grow-1 min-w-0 text-break"></span>
      <a id="loginLink" class="btn-outline theme-primary" href="/auth/login" hidden>Log in with Discord</a>
      <button type="button" id="logoutButton" class="btn-outline theme-secondary" hidden>Log out</button>
      <a class="btn-solid theme-primary" href="/play">Play</a>
    </div>
  </div>
</section>
<div class="accordion">
  <details class="accordion-item" id="languages" name="topSections">
    <summary class="accordion-header">Languages ${accordionIcon}</summary>
    <div class="accordion-body vstack gap-3">
      <input id="languageSearch" class="form-control" type="search" autocomplete="off" placeholder="Search languages" aria-label="Search languages">
      <p id="languageStatus" class="fs-sm fg-3 mb-0" role="status">Loading...</p>
      <ul id="languageList" class="list-unstyled overflow-y-auto mb-0"></ul>
    </div>
  </details>
  <details class="accordion-item" id="myGames" name="topSections">
    <summary class="accordion-header">My games ${accordionIcon}</summary>
    <div class="accordion-body vstack gap-3">
      <p id="gamesStatus" class="fs-sm fg-3 mb-0" role="status">Loading...</p>
      <ol id="gamesList" class="list-group overflow-y-auto mb-0" hidden></ol>
    </div>
  </details>
</div>`,
  script: `  function span(className, text) {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    return el;
  }

  const languageBox = document.getElementById("languages");
  const languageSearch = document.getElementById("languageSearch");
  const languageStatus = document.getElementById("languageStatus");
  const languageList = document.getElementById("languageList");
  let languages = null;

  function showLanguages() {
    if (!languages) return;
    const typed = languageSearch.value.trim();
    const matches = languages.filter((l) => l.name.toLowerCase().includes(typed.toLowerCase()));
    languageList.replaceChildren(...matches.map((l) => {
      const item = document.createElement("li");
      item.className = "py-1";
      item.textContent = l.name;
      return item;
    }));
    languageList.hidden = matches.length === 0;
    languageStatus.textContent = matches.length
      ? matches.length + " of " + languages.length
      : "0 of " + languages.length + ". No languages match \\"" + typed + "\\".";
  }

  // Fetched the first time the section opens. If that fails, opening it again retries.
  async function loadLanguages() {
    languageStatus.textContent = "Loading...";
    try {
      const response = await fetch("/api/languages");
      if (!response.ok) throw new Error();
      languages = await response.json();
      showLanguages();
    } catch {
      languageStatus.textContent = "Couldn't load the languages. Close this section and open it again to retry.";
    }
  }

  languageBox.addEventListener("toggle", () => {
    if (languageBox.open && !languages) loadLanguages();
  });
  languageSearch.addEventListener("input", showLanguages);

  const accountName = document.getElementById("accountName");
  const loginLink = document.getElementById("loginLink");
  const logoutButton = document.getElementById("logoutButton");
  const gamesBox = document.getElementById("myGames");
  const gamesStatus = document.getElementById("gamesStatus");
  const gamesList = document.getElementById("gamesList");
  const statusNames = { finished: "Finished", stopped: "Stopped", failed: "Ended early" };
  let loggedOutNote = "Loading...";

  function showLoggedOut(loginAvailable) {
    loggedOutNote = loginAvailable ? "Log in to see your games." : "Login isn't set up yet.";
    accountName.textContent = loginAvailable ? "" : loggedOutNote;
    loginLink.hidden = !loginAvailable;
    logoutButton.hidden = true;
    gamesStatus.textContent = loggedOutNote;
    gamesList.hidden = true;
    gamesList.replaceChildren();
  }

  async function loadAccount() {
    try {
      const response = await fetch("/api/me");
      const body = await response.json();
      if (response.status === 401) return showLoggedOut(body.loginAvailable);
      if (!response.ok) throw new Error();
      accountName.textContent = "Logged in as " + body.name;
      loginLink.hidden = true;
      logoutButton.hidden = false;
      if (gamesBox.open) loadGames();
    } catch {
      accountName.textContent = "Couldn't check your login.";
    }
  }

  // Right and wrong are a tinted badge with the word in it, never colour alone.
  const resultThemes = { Right: "theme-success", Wrong: "theme-danger", "No guess": "theme-secondary" };

  function roundItem(round) {
    const item = document.createElement("li");
    item.className = "py-1";
    const result = round.correct ? "Right" : round.guessed ? "Wrong" : "No guess";
    item.append(span("fw-semibold", "Round " + round.number + ": " + round.language), " ", span("badge badge-subtle " + resultThemes[result], result));
    for (const guess of round.guesses) {
      item.append(span("d-block fs-sm fg-3", "You said: " + guess.text + " (" + (guess.correct ? "right" : "wrong") + ")"));
    }
    return item;
  }

  function gameCard(game) {
    const card = document.createElement("li");
    card.className = "list-group-item";
    const rounds = document.createElement("ol");
    rounds.className = "list-unstyled mt-2 mb-0";
    rounds.append(...game.rounds.map(roundItem));
    card.append(
      span("d-block fs-sm fg-3", new Date(game.date).toLocaleString() + " · " + (statusNames[game.status] ?? game.status)),
      span("fw-semibold", game.correctRounds + " of " + game.rounds.length + " rounds right"),
      rounds,
    );
    return card;
  }

  // Fetched each time the section opens, so a game that just ended shows up.
  async function loadGames() {
    gamesStatus.textContent = "Loading...";
    try {
      const response = await fetch("/api/history");
      if (response.status === 401) {
        const body = await response.json();
        return showLoggedOut(body.loginAvailable);
      }
      if (!response.ok) throw new Error();
      const { games } = await response.json();
      gamesList.replaceChildren(...games.map(gameCard));
      gamesList.hidden = games.length === 0;
      gamesStatus.textContent = games.length
        ? games.length + (games.length === 1 ? " game" : " games")
        : "No games yet. A game shows up here once it has ended.";
    } catch {
      gamesStatus.textContent = "Couldn't load your games. Close this section and open it again to retry.";
    }
  }

  gamesBox.addEventListener("toggle", () => {
    if (gamesBox.open && !logoutButton.hidden) loadGames();
  });

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    const response = await fetch("/auth/logout", { method: "POST" }).catch(() => null);
    logoutButton.disabled = false;
    if (response?.ok) showLoggedOut(true);
    else accountName.textContent = "Couldn't log out. Please try again.";
  });

  loadAccount();`,
});
