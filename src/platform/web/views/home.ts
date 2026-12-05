import { styles } from "./styles";

// The public page: anyone can see the languages and log in to see their own games.
// It still shows the game's parts by their addresses, /api/languages, /api/history and /play, without
// importing the game. Building it from parts, like the dashboard, can come with the public website.
export const homePage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Language Jungle</title>
${styles}
<h1>Language Jungle</h1>
<p class="source"><a href="https://github.com/erkantaylan/Domex" target="_blank" rel="noopener">GitHub</a></p>
<div id="top">
<div id="account">
  <span id="accountName"></span>
  <a id="loginLink" class="button" href="/auth/login" hidden>Log in with Discord</a>
  <button type="button" id="logoutButton" hidden>Log out</button>
  <a class="button" href="/play">Play</a>
</div>
<details id="languages" name="topSections">
  <summary>Languages</summary>
  <input id="languageSearch" type="search" autocomplete="off" placeholder="Search languages" aria-label="Search languages">
  <p id="languageStatus" role="status">Loading...</p>
  <ul id="languageList"></ul>
</details>
<details id="myGames" name="topSections">
  <summary>My games</summary>
  <p id="gamesStatus" role="status">Loading...</p>
  <div id="gamesList" hidden></div>
</details>
</div>
<script>
  function span(className, text) {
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

  function roundItem(round) {
    const item = document.createElement("li");
    const result = round.correct ? "Right" : round.guessed ? "Wrong" : "No guess";
    item.append(span("language", "Round " + round.number + ": " + round.language), " · ", span(round.correct ? "right" : "", result));
    for (const guess of round.guesses) {
      item.append(span("meta", "You said: " + guess.text + " (" + (guess.correct ? "right" : "wrong") + ")"));
    }
    return item;
  }

  function gameCard(game) {
    const card = document.createElement("div");
    card.className = "game";
    const rounds = document.createElement("ol");
    rounds.append(...game.rounds.map(roundItem));
    card.append(
      span("meta", new Date(game.date).toLocaleString() + " · " + (statusNames[game.status] ?? game.status)),
      game.correctRounds + " of " + game.rounds.length + " rounds right",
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

  loadAccount();
</script>
</html>`;
