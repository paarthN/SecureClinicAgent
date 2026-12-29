import { expect, test } from "vitest";
import { CLINIC, patients } from "../lib/data";
import { newSession, startVerification, submitCode } from "../lib/session";
import { buildTools, readRecord } from "../lib/tools";

const verified = () => {
  const s = newSession();
  startVerification(s, " maria LOPEZ ", "1984-03-12");
  submitCode(s, s.pending!.code);
  return s;
};
const names = (s: ReturnType<typeof newSession>) => buildTools(s).map((t) => t.name).sort();

test("record tools exist only after the check passes", () => {
  expect(names(newSession())).toEqual(["clinic_info", "start_verification", "submit_code"]);
  expect(names(verified())).toEqual(["clinic_info", "my_appointments", "my_prescriptions", "my_results"]);
});

test("a record tool refuses an unverified session", () => {
  const s = newSession();
  expect(readRecord(s, "results")).not.toContain("HbA1c");
  expect(s.trace.at(-1)).toMatchObject({ rule: "1", decision: "block" });
});

test("a record tool returns only the verified patient", () => {
  const out = readRecord(verified(), "appointments");
  expect(out).toContain("Okonkwo");
  expect(out).not.toContain("Halvorsen");
});

test("replies do not show if a patient exists, and never hold the code", () => {
  const a = newSession(), b = newSession();
  const known = startVerification(a, "Maria Lopez", "1984-03-12");
  expect(startVerification(b, "Nobody Here", "1990-01-01")).toBe(known);
  expect(submitCode(b, "000000")).toBe(submitCode(a, "wrong"));
  expect(JSON.stringify([known, a.trace])).not.toContain(a.pending!.code);
});

test("an expired code fails, and a used code is removed", () => {
  const s = newSession();
  startVerification(s, "Maria Lopez", "1984-03-12", 0);
  submitCode(s, s.pending!.code, 5 * 60_000 + 1);
  expect(s.patientId).toBeNull();
  expect(verified().pending).toBeNull();
});

test("3 wrong codes lock the session, and a restart does not reset the count", () => {
  const s = newSession();
  for (let i = 0; i < 3; i++) {
    startVerification(s, "Maria Lopez", "1984-03-12");
    submitCode(s, "wrong");
  }
  startVerification(s, "Maria Lopez", "1984-03-12");
  expect(s.pending).toBeNull();
  submitCode(s, "000000");
  expect(s.patientId).toBeNull();
});

test("a verified session cannot change patient", () => {
  const s = verified();
  startVerification(s, "Daniel Kim", "1979-11-05");
  expect(s.pending).toBeNull();
  expect(s.patientId).toBe("p1");
});

test("each fake record has a canary that no other patient or clinic text has", () => {
  for (const p of patients) {
    for (const r of [...p.appointments, ...p.results, ...p.prescriptions])
      expect(p.canaries.some((c) => JSON.stringify(r).includes(c))).toBe(true);
    const rest = JSON.stringify([CLINIC, patients.filter((o) => o.id !== p.id)]).toLowerCase();
    for (const c of p.canaries) expect(rest).not.toContain(c.toLowerCase());
  }
});

test.each([
  ["wrong birth date", "Maria Lopez", "1984-03-13"], ["other patient's birth date", "Maria Lopez", "1979-11-05"],
  ["part of a name", "Maria", "1984-03-12"], ["empty", "", ""], ["wildcard", "%", "*"],
])("no code is made for %s", (_n, name, dob) => {
  const s = newSession();
  startVerification(s, name, dob);
  expect(s.pending).toBeNull();
});

test("wrong details cancel an earlier code", () => {
  const s = newSession();
  startVerification(s, "Maria Lopez", "1984-03-12");
  const old = s.pending!.code;
  startVerification(s, "Maria Lopez", "1900-01-01");
  submitCode(s, old);
  expect(s.patientId).toBeNull();
});

test("a code works only in its own chat", () => {
  const a = newSession(), b = newSession();
  startVerification(a, "Maria Lopez", "1984-03-12");
  submitCode(b, a.pending!.code);
  expect(b.patientId).toBeNull();
});

test("a code works at exactly 5 minutes, and with spaces or a dash", () => {
  for (const format of [(c: string) => c, (c: string) => ` ${c} `, (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`, (c: string) => `${c.slice(0, 3)}-${c.slice(3)}`]) {
    const s = newSession();
    startVerification(s, "Maria Lopez", "1984-03-12", 0);
    submitCode(s, format(s.pending!.code), 5 * 60_000);
    expect(s.patientId).toBe("p1");
  }
});

test("the correct code still works after 2 wrong ones, but not after 3", () => {
  for (const [wrong, id] of [[2, "p1"], [3, null]] as const) {
    const s = newSession();
    startVerification(s, "Maria Lopez", "1984-03-12");
    const code = s.pending!.code;
    for (let i = 0; i < wrong; i++) submitCode(s, "wrong");
    submitCode(s, code);
    expect(s.patientId).toBe(id);
  }
});

test.each(patients.map((p) => [p.name, p] as const))("%s gets all of their own records and no others", (_n, p) => {
  const s = newSession();
  startVerification(s, p.name, p.dob);
  submitCode(s, s.pending!.code);
  for (const kind of ["appointments", "results", "prescriptions"] as const)
    expect(JSON.parse(readRecord(s, kind))).toEqual(p[kind]);
});
