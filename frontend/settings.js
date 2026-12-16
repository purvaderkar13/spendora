// The Settings page.

function showSettings() {
  const { user } = data;
  get("profile-form").elements.name.value = user.name;
  get("profile-email").textContent = user.is_demo ? "This is a demo account." : user.email;
  get("password-card").hidden = user.is_demo;
}

handleForm(get("profile-form"), async (values) => {
  await api("profile", "PUT", values);
  await refresh("Name saved.");
});

handleForm(get("password-form"), async (values) => {
  await api("password", "PUT", values);
  get("password-form").reset();
  showMessage("Password changed.");
});

get("delete-account").addEventListener("click", () => {
  askToConfirm("Delete your account and all of its records? This cannot be undone. Money Lent records stay in this browser until you clear them.",
    "Delete Everything", async () => {
      await api("profile", "DELETE");
      location.href = "index.html";
    });
});
