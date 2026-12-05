import { dashboardLinks, page } from "./page";

export const loginPage = page({
  title: "Dashboard login",
  links: dashboardLinks,
  current: "/dashboard",
  body: `<section class="card mx-auto" style="max-width: 26rem">
  <div class="card-body">
    <h1 class="fs-xl mb-0">Dashboard login</h1>
    <form id="form" class="vstack gap-5" novalidate>
      <div class="form-field">
        <label class="form-label" for="username">Username</label>
        <input id="username" class="form-control" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="200">
      </div>
      <div class="form-field">
        <label class="form-label" for="password">Password</label>
        <input id="password" class="form-control" type="password" autocomplete="current-password" maxlength="200">
      </div>
      <button id="submit" class="btn-solid theme-primary">Log in</button>
      <div id="error" class="alert theme-danger" role="alert" hidden></div>
    </form>
  </div>
</section>`,
  script: `  const form = document.getElementById("form");
  const submit = document.getElementById("submit");
  const errorBox = document.getElementById("error");
  const password = document.getElementById("password");

  function showError(text) {
    errorBox.textContent = text;
    errorBox.hidden = false;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    submit.disabled = true;
    const response = await fetch("/dashboard/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: document.getElementById("username").value, password: password.value }),
    }).catch(() => null);
    submit.disabled = false;
    if (response?.ok) return location.reload();
    password.value = "";
    if (response?.status === 401) showError("Wrong username or password.");
    else if (response?.status === 429) showError("Too many wrong tries. Please wait a few minutes and try again.");
    else if (response?.status === 503) location.reload();
    else showError("Couldn't log in. Please try again.");
  });`,
});
