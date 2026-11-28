import { head } from "./frame";

export const loginPage = `${head("Dashboard login")}<h1>Dashboard login</h1>
<form id="form" novalidate>
  <label class="field"><span>Username</span><input id="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="200"></label>
  <label class="field"><span>Password</span><input id="password" type="password" autocomplete="current-password" maxlength="200"></label>
  <button id="submit">Log in</button>
  <p id="error" role="alert" hidden></p>
</form>
<script>
  const form = document.getElementById("form");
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
  });
</script>
</html>`;
