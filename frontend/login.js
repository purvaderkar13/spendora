// The login page. login.html shows the login form and login.html#signup the sign-up form.

function showForm() {
  const signingUp = location.hash === "#signup";
  get("signup").hidden = !signingUp;
  get("login").hidden = signingUp;
  document.title = `${signingUp ? "Create Account" : "Login"} | Spendora`;
}
window.addEventListener("hashchange", showForm);
showForm();

handleForm(get("login-form"), async (values) => {
  await api("login", "POST", values);
  location.href = "app.html";
});

handleForm(get("signup-form"), async (values) => {
  await api("signup", "POST", values);
  location.href = "app.html";
});

setUpExplore();

// Nobody who is signed in needs this page. Demo visitors do, to create an account.
api("me").then(({ user, demo_only }) => {
  if (demo_only) location.replace("app.html");
  if (user && !user.is_demo) location.replace("app.html");
}).catch(() => {});
