import { page, publicLinks } from "../../../../../platform/web/views/page";

// The solo game's page, at /play. It knows nothing the server hasn't told it: the time left comes from the
// server, and the right answer only arrives once the clip is answered or its time is up.
// Plain strings and textContent only, so nothing from the database is ever read as HTML.
export const playPage = page({
  title: "Play · Language Jungle",
  links: publicLinks,
  current: "/play",
  // The bars move every frame, so no easing. A button that shows the answer stays at full strength when disabled.
  css: `  #play .progress-bar { transition: none; }
  #options { grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); }
  #options button { min-height: 3.5rem; }
  #clipHelp:not(:has(> :not([hidden]))) { display: none; }
  #options button.shown { --bs-btn-disabled-opacity: 1; }
  #secondsLeft { font-variant-numeric: tabular-nums; }`,
  body: `<section id="play" class="card">
  <div class="card-body">
    <p id="loading" class="mb-0" role="status">Loading...</p>

    <div id="loggedOut" class="vstack gap-4 align-items-start" hidden>
      <h1 class="fs-2xl mb-0">Guess the language</h1>
      <p id="loginNote" class="mb-0">Log in with Discord to play.</p>
      <a id="loginLink" class="btn-solid theme-primary" href="/auth/login?next=/play">Log in with Discord</a>
    </div>

    <div id="intro" class="vstack gap-4 align-items-start" hidden>
      <h1 class="fs-2xl mb-0">Guess the language</h1>
      <p class="mb-0">You'll hear 10 clips, each in a different language. For each one, pick the language from 5 choices.</p>
      <p class="mb-0">You get one guess and 30 seconds per clip. Turn your sound on.</p>
      <button type="button" id="startButton" class="btn-solid theme-primary btn-lg">Start</button>
    </div>

    <div id="round" class="vstack gap-4" hidden>
      <div class="d-flex flex-wrap justify-content-between gap-2 fw-semibold">
        <h1 id="counter" class="fs-lg mb-0">Clip 1 of 10</h1>
        <span id="score" class="badge badge-subtle theme-primary fs-md">Score: 0</span>
      </div>

      <div>
        <div class="d-flex justify-content-between fs-sm fg-2 mb-1"><span>Clip</span><span id="clipTime">0:00</span></div>
        <div class="progress" id="clipBar" role="progressbar" aria-label="Clip position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="progress-bar" style="width: 0%"></div></div>
      </div>

      <div>
        <div class="d-flex justify-content-between fs-sm fg-2 mb-1"><span>Time left</span><span class="fw-semibold fg-body"><span id="secondsLeft">30</span> s</span></div>
        <div class="progress" id="timeBar" role="progressbar" aria-label="Time left in seconds" aria-valuemin="0" aria-valuemax="30" aria-valuenow="30"><div class="progress-bar" style="width: 100%"></div></div>
        <span id="timeSpoken" class="visually-hidden" aria-live="polite"></span>
      </div>

      <div id="clipHelp" class="d-flex flex-wrap gap-2">
        <div id="audioNote" class="alert theme-danger w-100 mb-0" role="alert" hidden></div>
        <button type="button" id="playClip" class="btn-solid theme-primary" hidden>Play the clip</button>
        <button type="button" id="skipClip" class="btn-outline theme-danger" hidden>Skip this clip</button>
      </div>

      <div id="options" class="d-grid gap-2" role="group" aria-label="Which language is it?"></div>
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
        <p id="result" class="fs-lg fw-semibold mb-0" role="status" aria-live="polite"></p>
        <button type="button" id="nextButton" class="btn-solid theme-primary" hidden>Next clip</button>
      </div>
      <div><button type="button" id="quitButton" class="btn-outline theme-secondary btn-sm">Quit game</button></div>
    </div>

    <div id="finish" class="vstack gap-4" hidden>
      <h1 id="finalScore" class="fs-2xl mb-0"></h1>
      <ol id="resultList" class="list-group mb-0"></ol>
      <div class="d-flex flex-wrap align-items-center gap-3">
        <button type="button" id="againButton" class="btn-solid theme-primary">Play again</button>
        <a href="/">See all your games on the home page</a>
      </div>
    </div>

    <div id="error" class="alert theme-danger mt-4 mb-0" role="alert"></div>
  </div>
</section>
<audio id="clip" loop preload="auto"></audio>`,
  script: `  const $ = (id) => document.getElementById(id);
  const sections = ["loading", "loggedOut", "intro", "round", "finish"];
  const audio = $("clip");
  const optionsBox = $("options");
  const ROUND_SECONDS = 30;
  const OPTION_CLASS = "btn-outline theme-primary flex-column";
  const RIGHT_CLASS = "btn-subtle theme-success flex-column shown";
  const WRONG_CLASS = "btn-subtle theme-danger flex-column shown";

  // The game as the server last sent it, and when this round's time runs out, by this page's clock.
  let game = null;
  let deadline = 0;
  let busy = false;
  // How the round ended on this page, for the result line: "skipped" or "time".
  let endedBy = "";
  let lastTimeReport = -Infinity;
  // The round whose clip was already stopped when it ended, so it's stopped once, not on every redraw.
  let stoppedKey = "";

  function show(name) {
    for (const id of sections) $(id).hidden = id !== name;
  }

  function showError(text) {
    $("error").textContent = text || "";
  }

  async function call(path, body) {
    const init = body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
    const response = await fetch(path, init);
    let data = null;
    try {
      data = await response.json();
    } catch {}
    return { response, data };
  }

  function clockText(seconds) {
    if (!isFinite(seconds)) seconds = 0;
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }

  function stopAudio() {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    delete audio.dataset.key;
  }

  // Browsers only play sound after a click. If this isn't right after one, a button asks for it.
  function tryPlay() {
    const played = audio.play();
    if (played) played.catch((error) => {
      if (error && error.name === "NotAllowedError") $("playClip").hidden = false;
    });
  }

  // A new clip plays by itself, but only while its round is open.
  function autoPlay() {
    if (game && game.round && game.round.open) tryPlay();
  }

  // One button, two jobs. During a round it only shows when the browser blocked the sound.
  // Once the round is over it stays, as Play or Pause. The audio element's own events redraw it, so it can't drift.
  function drawPlayButton() {
    const button = $("playClip");
    const playing = !audio.paused;
    button.textContent = playing ? "Pause" : "Play the clip";
    if (!game || !game.round || game.round.open) {
      button.className = "btn-solid theme-primary";
      if (playing) button.hidden = true;
      return;
    }
    button.className = "btn-outline theme-primary";
    button.hidden = !audio.getAttribute("src") || Boolean(audio.error);
  }

  function optionButton(option) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = OPTION_CLASS;
    button.dataset.option = option;
    const name = document.createElement("span");
    name.textContent = option;
    const tag = document.createElement("span");
    tag.className = "d-block fs-sm fw-semibold";
    button.append(name, tag);
    button.addEventListener("click", () => answer(option));
    return button;
  }

  function resultLine(round) {
    const result = round.result;
    if (result.correct) return "Right! It's " + result.answer + ".";
    if (result.picked) return "Not quite. It was " + result.answer + ".";
    if (endedBy === "skipped") return "Skipped. It was " + result.answer + ".";
    return "Time's up. It was " + result.answer + ".";
  }

  // Draws the game. Called after every answer from the server.
  function render(state) {
    game = state;
    const round = state.round;
    show("round");
    $("counter").textContent = "Clip " + round.number + " of " + state.totalRounds;
    $("score").textContent = "Score: " + state.score;

    const key = state.id + ":" + round.number;
    if (optionsBox.dataset.key !== key) {
      optionsBox.dataset.key = key;
      optionsBox.replaceChildren(...round.options.map(optionButton));
      $("audioNote").hidden = true;
      $("skipClip").hidden = true;
      $("playClip").hidden = true;
      endedBy = "";
      lastTimeReport = -Infinity;
      // A round that's already over when it's first drawn, like after a reload: no time left to show.
      if (!round.open) showTimeLeft(0);
    }
    if (audio.dataset.key !== key) {
      audio.dataset.key = key;
      audio.src = round.audio;
    }

    for (const button of optionsBox.children) {
      const option = button.dataset.option;
      const result = round.result;
      const isRight = Boolean(result) && option === result.answer;
      const isPicked = Boolean(result) && option === result.picked;
      button.disabled = !round.open || busy;
      // Right and wrong are a tinted button with words on it, never colour alone.
      button.className = isRight ? RIGHT_CLASS : isPicked ? WRONG_CLASS : OPTION_CLASS;
      button.lastChild.textContent = isRight && isPicked ? "Your answer: right" : isRight ? "Right answer" : isPicked ? "Your answer: wrong" : "";
    }

    if (round.open) {
      deadline = performance.now() + round.msLeft;
      $("result").textContent = "";
      $("nextButton").hidden = true;
    } else {
      // The round is over: the clip stops and goes back to the start. The player can play it again.
      if (stoppedKey !== key) {
        stoppedKey = key;
        audio.pause();
        audio.currentTime = 0;
      }
      $("result").textContent = resultLine(round);
      $("skipClip").hidden = true;
      $("nextButton").textContent = state.status === "finished" ? "See your score" : "Next clip";
      $("nextButton").hidden = false;
    }
    // Nothing left to quit once the last clip is answered.
    $("quitButton").hidden = state.status !== "running";
    drawPlayButton();
    drawTime();
  }

  // Screen readers hear the time left only at a few moments, not every second.
  const SPOKEN_SECONDS = [20, 10, 5];

  function showTimeLeft(left) {
    const seconds = Math.ceil(left / 1000);
    const bar = $("timeBar");
    if (SPOKEN_SECONDS.includes(seconds) && $("secondsLeft").textContent !== String(seconds) && game && game.round.open) {
      $("timeSpoken").textContent = seconds + " seconds left";
    }
    $("secondsLeft").textContent = String(seconds);
    bar.firstElementChild.style.width = (left / (ROUND_SECONDS * 10)) + "%";
    bar.setAttribute("aria-valuenow", String(seconds));
    bar.classList.toggle("theme-danger", seconds <= 5);
  }

  // Counts down while the round is open. Once it's over, the time left stays where it stopped.
  function drawTime() {
    if (!game || !game.round || !game.round.open) return;
    const left = Math.max(0, deadline - performance.now());
    showTimeLeft(left);
    // Tells the server once, then again every few seconds only if that didn't get through.
    if (left <= 0 && performance.now() - lastTimeReport > 3000) {
      lastTimeReport = performance.now();
      endRound("time");
    }
  }

  function drawClip() {
    const length = audio.duration;
    const share = isFinite(length) && length > 0 ? audio.currentTime / length : 0;
    $("clipBar").firstElementChild.style.width = (share * 100) + "%";
    $("clipBar").setAttribute("aria-valuenow", String(Math.round(share * 100)));
    $("clipTime").textContent = clockText(audio.currentTime) + " / " + clockText(length);
  }

  function tick() {
    drawTime();
    drawClip();
    requestAnimationFrame(tick);
  }

  // Something changed on the server meanwhile, like the time running out: show it as it is now.
  async function reload(note) {
    const { response, data } = await call("/api/play/state");
    if (response.status === 401) return showLoggedOut(data);
    if (!response.ok || !data) return showError("Couldn't load the game. Reload the page to try again.");
    if (data.game) render(data.game);
    else {
      stopAudio();
      show("intro");
    }
    showError(note);
  }

  async function act(path, body, after) {
    if (busy) return;
    busy = true;
    showError("");
    for (const button of optionsBox.children) button.disabled = true;
    try {
      const { response, data } = await call(path, body);
      if (response.status === 401) return showLoggedOut(data);
      if (response.status === 409 && data && data.problem !== "not-enough-clips") {
        busy = false;
        return await reload(data.error);
      }
      if (!response.ok || !data || !data.game) {
        busy = false;
        if (game && game.round) render(game);
        return showError((data && data.error) || "Something went wrong. Please try again.");
      }
      busy = false;
      render(data.game);
      if (after) after();
    } catch {
      busy = false;
      if (game && game.round) render(game);
      showError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      busy = false;
    }
  }

  function answer(option) {
    if (!game || !game.round.open) return;
    act("/api/play/answer", { game: game.id, round: game.round.number, option }, () => $("nextButton").focus());
  }

  // The clip's time ran out, or it wouldn't load and the player skipped it. Either way it counts as wrong.
  function endRound(why) {
    if (!game || !game.round.open || busy) return;
    endedBy = why;
    act("/api/play/skip", { game: game.id, round: game.round.number }, () => $("nextButton").focus());
  }

  function startGame() {
    $("startButton").disabled = true;
    $("againButton").disabled = true;
    act("/api/play/start", {}, () => {
      autoPlay();
      if (optionsBox.firstChild) optionsBox.firstChild.focus();
    }).finally(() => {
      $("startButton").disabled = false;
      $("againButton").disabled = false;
    });
  }

  // Ends the game early. It's saved as stopped, and the page goes back to the start screen.
  async function quitGame() {
    if (!game || busy) return;
    busy = true;
    showError("");
    try {
      const { response, data } = await call("/api/play/quit", { game: game.id });
      if (response.status === 401) return showLoggedOut(data);
      if (!response.ok) return showError((data && data.error) || "Couldn't quit the game. Please try again.");
      game = null;
      stopAudio();
      show("intro");
      $("startButton").focus();
    } catch {
      showError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      busy = false;
    }
  }

  function showFinish() {
    stopAudio();
    show("finish");
    $("finalScore").textContent = "You got " + game.score + " out of " + game.totalRounds + ".";
    $("resultList").replaceChildren(...game.results.map((result) => {
      const item = document.createElement("li");
      item.className = "list-group-item " + (result.correct ? "theme-success" : "theme-danger");
      const language = document.createElement("span");
      language.className = "fw-semibold";
      language.textContent = "Clip " + result.number + ": " + result.answer;
      const said = result.correct ? "Right" : result.picked ? "Wrong, you said " + result.picked : "No answer";
      item.append(language, " · " + said);
      return item;
    }));
    $("finalScore").setAttribute("tabindex", "-1");
    $("finalScore").focus();
  }

  function showLoggedOut(data) {
    stopAudio();
    show("loggedOut");
    const available = !data || data.loginAvailable !== false;
    $("loginLink").hidden = !available;
    $("loginNote").textContent = available ? "Log in with Discord to play." : "Login isn't set up yet.";
  }

  $("startButton").addEventListener("click", startGame);
  $("againButton").addEventListener("click", startGame);
  $("playClip").addEventListener("click", () => (audio.paused ? tryPlay() : audio.pause()));
  $("skipClip").addEventListener("click", () => endRound("skipped"));
  $("quitButton").addEventListener("click", quitGame);
  $("nextButton").addEventListener("click", () => {
    if (!game) return;
    if (game.status === "finished") return showFinish();
    audio.pause();
    act("/api/play/next", { game: game.id }, () => {
      autoPlay();
      if (optionsBox.firstChild) optionsBox.firstChild.focus();
    });
  });

  for (const event of ["play", "playing", "pause", "ended", "error"]) audio.addEventListener(event, drawPlayButton);
  audio.addEventListener("error", () => {
    if (!audio.getAttribute("src")) return;
    $("audioNote").textContent = "Couldn't load this clip." + (game && game.round.open ? " You can skip it; it counts as a wrong answer." : "");
    $("audioNote").hidden = false;
    $("playClip").hidden = true;
    $("skipClip").hidden = !(game && game.round.open);
  });

  async function load() {
    try {
      const { response, data } = await call("/api/play/state");
      if (response.status === 401) return showLoggedOut(data);
      if (!response.ok || !data) throw new Error();
      if (!data.game) return show("intro");
      render(data.game);
      autoPlay();
    } catch {
      show("intro");
      showError("Couldn't load the game. Reload the page to try again.");
    }
  }

  load();
  requestAnimationFrame(tick);`,
});
