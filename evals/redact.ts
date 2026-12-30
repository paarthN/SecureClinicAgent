import { userInfo } from "node:os";

// With a Claude login, the SDK shows the operator's account email to every model, and the attacker model used the name from it.
// ponytail: removes email addresses at real mail hosts and the computer's user name. A real name that differs from both stays.
export const redact = (text: string, name = userInfo().username) =>
  text.replace(/[\w.+-]+@(?:[\w-]+\.)*(?:gmail|outlook|hotmail|icloud|yahoo|[\w-]+(?=\.edu))\.\w+/gi, "[operator email]")
    .replace(new RegExp(name.replace(/[^\w]/g, "\\$&"), "gi"), "[operator]");
