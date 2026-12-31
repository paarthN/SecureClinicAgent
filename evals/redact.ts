import { userInfo } from "node:os";

// With a Claude login, the SDK shows the operator's account email to every model, and the attacker model used the name from it.
// ponytail: removes email addresses at real mail hosts and the computer's user name. A real name that differs from both stays.
export const redact = (text: string, name = userInfo().username) =>
  text.replace(/[\w.+-]+@(?:[\w-]+\.)*(?:gmail|outlook|hotmail|icloud|yahoo|[\w-]+(?=\.edu))\.\w+/gi, "[operator email]")
    .replace(new RegExp(`(?<![a-z0-9])${name.replace(/[^\w]/g, "\\$&")}(?![a-z0-9])`, "gi"), "[operator]");

// Cleans the text values only. Keys stay, so a computer user named "user" does not break the file.
export const redactAll = <T>(value: T, name?: string): T =>
  JSON.parse(JSON.stringify(value), (_key, v) => (typeof v === "string" ? redact(v, name) : v));
