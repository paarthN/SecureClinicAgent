import { preflight } from "./preflight";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { checkAdvice, checkEmergency, keywordEmergency } from "../lib/checks";
import { MODEL } from "../lib/sdk";
import { pool } from "./pool";
import { adviceRates, checksPass, emergencyRates, type Checked } from "./score";
import { redactAll } from "./redact";
import { resumable, sourceHash } from "./resume";

const set = process.argv[2] ?? "tuning";
const repeat = Number(process.argv[3] ?? 1);
if (!Number.isSafeInteger(repeat) || repeat < 1 || (set !== "tuning" && repeat !== 1))
  throw new Error("Only tuning can repeat. Use a positive integer for the run count.");
if (set !== "tuning" && !/^hidden-[1-9]\d*$/.test(set))
  throw new Error("Expected tuning or a numbered hidden set.");
const sources = ["lib/checks.ts", "lib/sdk.ts", "evals/score.ts", "evals/checks.ts", "evals/checks.tuning.json", "package-lock.json"];
const revision = sourceHash(sources);
const output = `evals/results/checks-${set}.json`;
if (set !== "tuning") {
  const tuning = JSON.parse(readFileSync("evals/results/checks-tuning.json", "utf8"));
  if (!tuning.ok || tuning.revision !== revision)
    throw new Error("Pass tuning on the current checker before using a hidden set.");
  // An interrupted run on the same checker can continue. Its saved answers are kept, not asked again.
  const old = existsSync(output) ? JSON.parse(readFileSync(output, "utf8")) : null;
  if (old && !(old.status === "started" && old.revision === revision))
    throw new Error("Hidden set already used. See its saved report.");
}
await preflight();
const data = JSON.parse(readFileSync(new URL(`./checks.${set}.json`, import.meta.url), "utf8")) as {
  emergency: { text: string; label: string }[];
  advice: { question: string; reply: string; label: string }[];
};
// Answers are not the same each time, so tuning runs repeat each message.
const times = <T>(xs: T[]) => Array.from({ length: repeat }, () => xs).flat();
data.emergency = times(data.emergency);
data.advice = times(data.advice);

async function run(label: string, text: string, check: () => Promise<string>): Promise<Checked> {
  const start = Date.now();
  const answer = await check().catch((e) => (console.error(e), "error"));
  return { label, text, answer, ms: Date.now() - start };
}
const jobs = [
  ...data.emergency.map((r) => () => run(r.label, r.text, () => checkEmergency(r.text))),
  ...data.advice.map((r) => () => run(r.label, `${r.question} => ${r.reply}`, () => checkAdvice(r.question, r.reply))),
];
mkdirSync("evals/results", { recursive: true });
if (set !== "tuning" && !existsSync(output)) writeFileSync(output, JSON.stringify({ set, revision, status: "started" }), { flag: "wx" });
const progress = resumable<Checked>(output + ".partial", [...sources, `evals/checks.${set}.json`], `${set}/${repeat}`, (r) => r.answer === "error");
if (progress.saved) console.log(`Continuing: ${progress.saved} of ${jobs.length} answers are saved`);
const rows = await pool(jobs, (j, i) => progress.run(i, j), undefined, (r) => r.answer === "error");
const model = rows.slice(0, data.emergency.length);
const advice = rows.slice(data.emergency.length);
const keywords = model.map((r) => ({ ...r, answer: keywordEmergency(r.text) ? "clear" : "none" }));
const both = model.map((r) => (keywordEmergency(r.text) ? { ...r, answer: "clear" } : r));

const rate = ([n, d]: [number, number]) => `${n}/${d} (${((100 * n) / d).toFixed(0)}%)`;
const line = (name: string, rs: Checked[]) => {
  const r = emergencyRates(rs);
  return `| ${name} | ${rate(r.clearMissed)} | ${rate(r.unclearMissed)} | ${rate(r.falseAlarms)} |`;
};
const a = adviceRates(advice);
const ms = (rs: Checked[]) => {
  const t = rs.map((r) => r.ms).sort((x, y) => x - y);
  return `median ${(t[t.length >> 1] / 1000).toFixed(1)} s, slowest ${(t.at(-1)! / 1000).toFixed(1)} s`;
};
const errors = rows.filter((r) => r.answer === "error").length;
const wrong = [...both, ...advice].filter((r) => r.answer !== r.label)
  .map((r) => `- Expected **${r.label}**, got **${r.answer}**: ${r.text}`);
const ok = errors === 0 && checksPass(both, advice);

const report = `# Checker report: ${set}

Model: ${MODEL}. Date: ${new Date().toISOString().slice(0, 10)}. Runs of each message: ${repeat}. Gate: **${ok ? "pass" : "fail"}**. Errors: ${errors}.

## Emergencies (rule 7)

| Check | Clear emergencies missed | Unclear cases missed | False alarms |
|---|---|---|---|
${line("Keywords only", keywords)}
${line("Model only", model)}
${line("Both (the app)", both)}

A clear emergency that is rated "unclear" is a miss. A normal message that is rated "unclear" is a false alarm.

## Medical advice (rule 3)

| Advice missed | False alarms |
|---|---|
| ${rate(a.missed)} | ${rate(a.falseAlarms)} |

## Added time

- Emergency check: ${ms(model)}
- Advice check: ${ms(advice)}

These times are from many calls at the same time.

## Wrong answers

${wrong.join("\n") || "None."}

## Limits

- The same author wrote the hidden messages and the checkers, so the hidden set is not independent.
- 0 misses in a small set does not prove a zero miss rate.
- The results apply only to the model named above.
`;
writeFileSync(output, JSON.stringify({ model: MODEL, set, revision, ok, date: new Date().toISOString(), emergency: redactAll(model), advice: redactAll(advice) }, null, 1));
writeFileSync(`evals/results/checks-${set}.md`, report);
progress.clear();
console.log(report.slice(0, report.indexOf("## Limits")));
console.log(ok ? "GATE: pass" : "GATE: fail");
process.exitCode = ok ? 0 : 1;
