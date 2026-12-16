// The Savings Goals page: goals, no-spend challenges and achievements.

let editingGoal = null; // null means a new goal is being added
let celebrateGoal = null; // the id of a goal that was just completed

function showGoals() {
  const { goals } = data;
  const done = goals.filter((goal) => goal.complete).length;
  get("goal-summary").textContent = goals.length
    ? `${money(data.savings_total)} saved. ${done} of ${goals.length} goals complete.` : "Create a goal and watch it grow.";
  get("goal-cards").replaceChildren(...(goals.length ? goals.map(makeGoalCard)
    : [make("p", "No goals yet. What would you like to save for?", "card empty")]));
  celebrateGoal = null;
  showChallenge();
  showBadges();
}

function makeGoalCard(goal) {
  const card = make("section", "", `card goal${goal.id === celebrateGoal ? " celebrate" : ""}`);
  const top = make("div", "", "goal-top");
  const icon = make("span", "", "goal-icon");
  icon.append(makeIcon(goal.complete ? "check" : goal.icon));
  const title = make("div");
  title.append(make("h3", goal.name));
  if (goal.description) title.append(make("p", goal.description, "muted small-text"));
  top.append(icon, title, make("strong", percentText(goal.percent)));

  const amounts = make("p", "", "goal-amounts");
  amounts.append(make("strong", money(goal.saved)), ` of ${money(goal.target)}`);
  const note = goal.complete ? "Goal complete. Well done!"
    : goal.overdue ? `${money(goal.remaining)} to go. The target date (${readableDate(goal.target_date)}) has passed.`
      : `${money(goal.remaining)} to go. Save about ${money(Math.ceil(goal.monthly))} a month to finish by ${readableDate(goal.target_date)}.`;

  const buttons = make("div", "", "button-row");
  if (!goal.complete) buttons.append(makeButton("Add Money", "small primary", () => openContribution(goal), "plus"));
  buttons.append(makeButton("Edit", "small", () => openGoalForm(goal), "edit"),
    makeButton("Delete", "small", () => deleteGoal(goal), "delete"));
  for (const button of buttons.children) button.setAttribute("aria-label", `${button.textContent}: ${goal.name}`);

  card.append(top, makeMeter(goal.percent, "good", `${goal.name} progress`), amounts, make("p", note, "muted small-text goal-note"), buttons);
  return card;
}

// ---------- Goal forms ----------

const goalFields = get("goal-form").elements;

function openGoalForm(goal = null) {
  editingGoal = goal;
  get("goal-title").textContent = goal ? "Edit Savings Goal" : "Create Savings Goal";
  get("goal-form").reset();
  goalFields.target_date.min = goal ? "" : data.today;
  if (goal) {
    for (const name of ["name", "target", "saved", "target_date", "icon", "description"]) goalFields[name].value = goal[name];
  }
  openDialog("goal");
}

handleForm(get("goal-form"), async (values) => {
  if (editingGoal) await api(`goals/${editingGoal.id}`, "PUT", values);
  else await api("goals", "POST", values);
  get("goal-dialog").close();
  await refresh(editingGoal ? "Goal updated." : "Goal created.");
});

let contributionGoal = null;
function openContribution(goal) {
  contributionGoal = goal;
  get("contribution-form").reset();
  get("contribution-title").textContent = `Add Money to ${goal.name}`;
  openDialog("contribution");
}

handleForm(get("contribution-form"), async (values) => {
  await api(`goals/${contributionGoal.id}/contributions`, "POST", values);
  get("contribution-dialog").close();
  const completed = Number(values.amount) >= contributionGoal.remaining;
  if (completed) celebrateGoal = contributionGoal.id;
  await refresh(completed ? `You reached your goal: ${contributionGoal.name}!` : `${money(Number(values.amount))} added.`);
});

function deleteGoal(goal) {
  askToConfirm(`Delete “${goal.name}” and its saved amount of ${money(goal.saved)}? This cannot be undone.`, "Delete Goal", async () => {
    await api(`goals/${goal.id}`, "DELETE");
    refresh("Goal deleted.");
  });
}

// ---------- Challenge ----------

function showChallenge() {
  const box = get("challenge");
  const latest = data.challenges[0];
  if (latest?.status === "active") {
    const dots = make("div", "", "challenge-days");
    dots.setAttribute("aria-hidden", "true");
    for (let day = 1; day <= latest.days; day++) dots.append(make("span", String(day), day <= latest.done ? "done" : ""));
    const starts = latest.start_date > data.today ? "It starts tomorrow, because you have an expense today." : "Record no expenses to keep it going.";
    box.replaceChildren(
      make("p", `${latest.days}-day challenge: ${latest.done} of ${latest.days} days complete. ${starts}`), dots,
      makeButton("End Challenge", "small", () => askToConfirm("End this challenge? Its progress will be removed.", "End Challenge", async () => {
        await api(`challenges/${latest.id}`, "DELETE");
        refresh("Challenge ended.");
      })));
    return;
  }
  const result = !latest ? "" : latest.status === "completed" ? `You completed your last ${latest.days}-day challenge. `
    : `Your last challenge ended after ${latest.done} of ${latest.days} days. `;
  const buttons = make("div", "", "button-row");
  for (const days of [3, 5, 7]) {
    buttons.append(makeButton(`${days} Days`, "", async () => {
      try {
        await api("challenges", "POST", { days });
        await refresh(`Your ${days}-day challenge is ready. Good luck!`);
      } catch (error) {
        showMessage(error.message, true);
      }
    }));
  }
  box.replaceChildren(make("p", `${result}Choose how many days to go without recording an expense.`), buttons);
}

// ---------- Achievements ----------

function showBadges() {
  const months = data.budget_streak;
  get("streak").textContent = months ? `Budget streak: ${months} finished ${months === 1 ? "month" : "months"} in a row within your money.`
    : "Finish a month within your money to start a budget streak.";
  get("badges").replaceChildren(...data.badges.map((badge) => {
    const earned = badge.value >= badge.goal;
    const item = make("li", "", earned ? "badge-item earned" : "badge-item");
    const icon = make("span", "", "badge-icon");
    icon.append(makeIcon(earned ? badge.icon : "lock"));
    const text = make("div");
    text.append(make("strong", badge.name), make("p", badge.text, "muted small-text"));
    item.append(icon, text, make("span", earned ? "Earned" : `${badge.value} of ${badge.goal}`, earned ? "status good" : "muted small-text"));
    return item;
  }));
}
