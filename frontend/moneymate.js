// The MoneyMate page. The answers come from moneymate.py on the server.

const QUESTIONS = [
  "Where did most of my money go?",
  "How much can I spend this week?",
  "Which category increased this month?",
  "How can I save ₹1,000 next month?",
  "Compare my last two months.",
];

function showMoneyMate() {
  if (get("chat-log").childElementCount) return; // keep the conversation
  addChat("mate", `Hi ${data.user.name.split(" ")[0]}! I’m MoneyMate. Ask me about your spending, budgets or goals.`);
  get("suggestions").replaceChildren(...QUESTIONS.map((text) => makeButton(text, "small", () => ask(text))));
}

function addChat(who, text) {
  const message = make("div", "", `chat-message ${who}`);
  message.append(make("span", who === "mate" ? "MoneyMate" : "You", "visually-hidden"), make("p", text));
  get("chat-log").append(message);
  get("chat-log").scrollTop = get("chat-log").scrollHeight;
  return message;
}

let waiting = false;
async function ask(question) {
  if (waiting) return;
  waiting = true;
  addChat("you", question);
  try {
    const { answer } = await api("moneymate", "POST", { question });
    addChat("mate", answer);
  } catch (error) {
    addChat("mate problem", error.message);
  } finally {
    waiting = false;
  }
}

get("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = get("chat-form").elements.question;
  const question = input.value.trim();
  if (!question || waiting) return;
  input.value = "";
  ask(question);
});
