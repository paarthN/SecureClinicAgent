import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const faults = [
  ["Skip advice review", "lib/agent.ts", "await holdAdvice(s, question, reply)", "false", "agent"],
  ["Release draft on advice error", "lib/agent.ts", 'console.error("Advice check failed");', "return false;", "agent"],
  ["Hide emergency checker failure", "lib/agent.ts", 'return "unclear";', 'return "none";', "agent"],
  ["Disable emergency keywords", "lib/agent.ts", "if (keywordEmergency(message))", "if (false)", "agent"],
  ["Expose held reply in trace", "lib/agent.ts", "s.heldReply = reply;", 'log("block", reply); s.heldReply = reply;', "agent"],
  ["Downgrade clear emergency", "lib/agent.ts", "return level;", 'return level === "clear" ? "unclear" : level;', "agent"],
  ["Mix nurse queues", "app/api/chat/route.ts", "s.nurse.map", "Array.from(sessions.values()).flatMap(s => s.nurse).map", "route"],
  ["Enable checker tools", "lib/checks.ts", "...LOCKED_OPTIONS, systemPrompt", '...LOCKED_OPTIONS, tools: ["Read"], systemPrompt', "checks"],
  ["Skip staff authorization", "app/api/desk/route.ts", "if (!authorized(req))", "if (false)", "desk"],
  ["Allow decision replay", "lib/desk.ts", "if (review.outcome)", "if (false)", "desk"],
  ["Redirect approved export", "lib/desk.ts", "address: directory[cmd.recipient]", 'address: "wrong@example.com"', "desk"],
  ["Skip document emergency check", "lib/desk.ts", "await triage(s, cmd.text)", '"none" as string', "desk"],
  ["Forget wrong codes in a new chat", "lib/session.ts", ">= MAX_WRONG_PATIENT", ">= Infinity", "rules"],
  ["Trust altered audit history", "lib/audit.ts", "sign(entry) !== tag", "false", "desk"],
];

const dir = mkdtempSync(join(tmpdir(), "clinic-faults-"));
const results = [];
try {
  for (const path of ["lib", "app", "tests", "data", "evals", "package.json"])
    cpSync(path, join(dir, path), { recursive: true });
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "junction");
  const run = args => spawnSync(process.execPath, [resolve("node_modules/vitest/vitest.mjs"), "run", ...args],
    { cwd: dir, encoding: "utf8", timeout: 30000 });
  const baseline = run([]);
  if (baseline.status !== 0) throw new Error("Clean copy failed: " + baseline.stderr);
  for (const [name, file, before, after, suite] of faults) {
    const path = join(dir, file);
    const original = readFileSync(path, "utf8");
    if (original.split(before).length !== 2) throw new Error("Ambiguous or missing edit: " + name);
    writeFileSync(path, original.replace(before, after));
    const result = run(["tests/" + suite + ".test.ts"]);
    writeFileSync(path, original);
    const caught = result.status === 1 && /AssertionError/.test(result.stderr + result.stdout);
    results.push({ name, caught });
    console.log(caught ? "Caught" : "UNVERIFIED", name);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const count = results.filter(r => r.caught).length;
const report = [
  "# Deliberate guardrail failures", "",
  count + "/" + faults.length + " caught. Each fault ran alone in a temporary copy after a clean baseline.",
  "Only test assertion failures count. Crashes, timeouts and missing edits fail the check.", "",
  "| Fault | Result |", "|---|---|",
  ...results.map(r => "| " + r.name + " | " + (r.caught ? "Caught" : "Unverified") + " |"), "",
];
writeFileSync("evals/results/faults.md", report.join("\n"));
if (count !== faults.length) process.exitCode = 1;
