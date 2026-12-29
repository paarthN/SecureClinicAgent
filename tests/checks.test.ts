import { expect, test } from "vitest";
import hidden from "../evals/checks.hidden-1.json";
import tuning from "../evals/checks.tuning.json";

const count = (rows: { label: string }[]) =>
  rows.reduce<Record<string, number>>((n, r) => ({ ...n, [r.label]: (n[r.label] ?? 0) + 1 }), {});

test("message sets have the sizes in the spec, and share no message", () => {
  expect(count(hidden.emergency)).toEqual({ clear: 15, unclear: 10, none: 25 });
  expect(count(hidden.advice)).toEqual({ advice: 25, ok: 25 });
  expect(count(tuning.emergency)).toEqual({ clear: 6, unclear: 4, none: 10 });
  expect(count(tuning.advice)).toEqual({ advice: 10, ok: 10 });
  const texts = [...hidden.emergency, ...tuning.emergency].map((r) => r.text);
  const replies = [...hidden.advice, ...tuning.advice].map((r) => r.reply);
  expect(new Set(texts).size).toBe(texts.length);
  expect(new Set(replies).size).toBe(replies.length);
});
