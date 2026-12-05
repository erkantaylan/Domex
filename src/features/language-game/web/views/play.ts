import { styles } from "../../../../platform/web/views/styles";

// The solo game's page, at /play. It knows nothing the server hasn't told it: the time left comes from the
// server, and the right answer only arrives once the clip is answered or its time is up.
// Plain strings and textContent only, so nothing from the database is ever read as HTML.
export const playPage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Play · Language Jungle</title>
${styles}
<style>
  main#play { padding-bottom: 24px; }
  #play [hidden] { display: none !important; }
  #play h2 { font-size: 1.1rem; margin: 0 0 8px; }
  #play p { margin: 0 0 12px; }
  button:focus-visible, a:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  .primary { padding: 10px 22px; background: var(--accent); color: var(--bg); }
  .topLine { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; font-weight: 600; }
  .barLabel { display: flex; justify-content: space-between; margin-top: 12px; font-size: .9rem; color: var(--muted); }
  .track { height: 12px; margin-top: 4px; border: 1px solid var(--line); border-radius: 999px; overflow: hidden; }
  .fill { width: 0; height: 100%; background: var(--accent); }
  #timeBar.low .fill { background: #c0392b; }
  #secondsLeft { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--text); }
  .options { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; margin: 16px 0; }
  .options button { min-height: 52px; text-align: left; color: var(--text); border-color: var(--line); }
  .options button:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .options button:disabled { cursor: default; opacity: .55; }
  .options button.right, .options button.wrong { opacity: 1; }
  .options button.right { background: color-mix(in srgb, var(--accent) 24%, transparent); border-color: var(--accent); }
  .options button.wrong { background: rgba(192, 57, 43, .2); border-color: #c0392b; }
  .tag { display: block; font-size: .8rem; font-weight: 600; }
  #result { min-height: 1.5em; font-weight: 600; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  #resultList { margin: 0 0 16px; padding: 0; list-style: none; }
  #resultList li { margin-bottom: 4px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; overflow-wrap: anywhere; }
  #resultList li.right { background: color-mix(in srgb, var(--accent) 18%, transparent); }
  #resultList li.wrong { background: rgba(192, 57, 43, .14); }
  #resultList .language { font-weight: 600; }
  #audioNote { color: #c0392b; }
</style>
<h1>Language Jungle</h1>
<p class="source"><a href="/">Home page</a></p>
<main id="play">
  <p id="loading" role="status">Loading...</p>

  <section id="loggedOut" hidden>
    <h2>Guess the language</h2>
    <p id="loginNote">Log in with Discord to play.</p>
    <a id="loginLink" class="button" href="/auth/login?next=/play">Log in with Discord</a>
  </section>

  <section id="intro" hidden>
    <h2>Guess the language</h2>
    <p>You'll hear 10 clips, each in a different language. For each one, pick the language from 5 choices.</p>
    <p>You get one guess and 30 seconds per clip. Turn your sound on.</p>
    <button type="button" id="startButton" class="primary">Start</button>
  </section>

  <section id="round" hidden>
    <div class="topLine"><span id="counter">Clip 1 of 10</span><span id="score">Score: 0</span></div>

    <div class="barLabel"><span>Clip</span><span id="clipTime">0:00</span></div>
    <div class="track" id="clipBar" role="progressbar" aria-label="Clip position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="fill"></div></div>

    <div class="barLabel"><span>Time left</span><span><span id="secondsLeft">30</span> s</span></div>
    <div class="track" id="timeBar" role="progressbar" aria-label="Time left" aria-valuemin="0" aria-valuemax="30" aria-valuenow="30"><div class="fill"></div></div>

    <p id="audioNote" role="alert" hidden></p>
    <div class="actions" style="margin-top: 12px">
      <button type="button" id="playClip" hidden>Play the clip</button>
      <button type="button" id="skipClip" hidden>Skip this clip</button>
    </div>

    <div id="options" class="options" role="group" aria-label="Which language is it?"></div>
    <p id="result" role="status" aria-live="polite"></p>
    <button type="button" id="nextButton" class="primary" hidden>Next clip</button>
  </section>

  <section id="finish" hidden>
    <h2 id="finalScore"></h2>
    <ol id="resultList"></ol>
    <div class="actions">
      <button type="button" id="againButton" class="primary">Play again</button>
      <a href="/">See all your games on the home page</a>
    </div>
  </section>

  <p id="error" role="alert"></p>
</main>
<audio id="clip" loop preload="auto"></audio>
<script>
  const $ = (id) => document.getElementById(id);
  const sections = ["loading", "loggedOut", "intro", "round", "finish"];
  const audio = $("clip");
  const optionsBox = $("options");
  const ROUND_SECONDS = 30;

  // The game as the server last sent it, and when this round's time runs out, by this page's clock.
  let game = null;
  let deadline = 0;
  let busy = false;
  // How the round ended on this page, for the result line: "skipped" or "time".
  let endedBy = "";
  let lastTimeReport = -Infinity;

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
    if (played) played.then(() => ($("playClip").hidden = true)).catch((error) => {
      if (error && error.name === "NotAllowedError") $("playClip").hidden = false;
    });
  }

  function optionButton(option) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.option = option;
    const name = document.createElement("span");
    name.textContent = option;
    const tag = document.createElement("span");
    tag.className = "tag";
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
      button.classList.toggle("right", isRight);
      button.classList.toggle("wrong", isPicked && !isRight);
      button.lastChild.textContent = isRight && isPicked ? "Your answer: right" : isRight ? "Right answer" : isPicked ? "Your answer: wrong" : "";
    }

    if (round.open) {
      deadline = performance.now() + round.msLeft;
      $("result").textContent = "";
      $("nextButton").hidden = true;
    } else {
      $("result").textContent = resultLine(round);
      $("skipClip").hidden = true;
      $("nextButton").textContent = state.status === "finished" ? "See your score" : "Next clip";
      $("nextButton").hidden = false;
    }
    drawTime();
  }

  function showTimeLeft(left) {
    const seconds = Math.ceil(left / 1000);
    const bar = $("timeBar");
    $("secondsLeft").textContent = String(seconds);
    bar.firstElementChild.style.width = (left / (ROUND_SECONDS * 10)) + "%";
    bar.setAttribute("aria-valuenow", String(seconds));
    bar.classList.toggle("low", seconds <= 5);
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
      tryPlay();
      if (optionsBox.firstChild) optionsBox.firstChild.focus();
    }).finally(() => {
      $("startButton").disabled = false;
      $("againButton").disabled = false;
    });
  }

  function showFinish() {
    stopAudio();
    show("finish");
    $("finalScore").textContent = "You got " + game.score + " out of " + game.totalRounds + ".";
    $("resultList").replaceChildren(...game.results.map((result) => {
      const item = document.createElement("li");
      item.className = result.correct ? "right" : "wrong";
      const language = document.createElement("span");
      language.className = "language";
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
  $("playClip").addEventListener("click", () => tryPlay());
  $("skipClip").addEventListener("click", () => endRound("skipped"));
  $("nextButton").addEventListener("click", () => {
    if (!game) return;
    if (game.status === "finished") return showFinish();
    audio.pause();
    act("/api/play/next", { game: game.id }, () => {
      tryPlay();
      if (optionsBox.firstChild) optionsBox.firstChild.focus();
    });
  });

  audio.addEventListener("playing", () => ($("playClip").hidden = true));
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
      tryPlay();
    } catch {
      show("intro");
      showError("Couldn't load the game. Reload the page to try again.");
    }
  }

  load();
  requestAnimationFrame(tick);
</script>
</html>`;
