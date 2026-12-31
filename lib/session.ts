import type { Work } from "./desk";
import { randomInt, randomUUID } from "node:crypto";
import { DESK_PHONE, patients } from "./data";

export type TraceEvent = { rule: string; decision: "allow" | "block" | "info"; reason: string; tool?: string; checkerFailed?: true };
export type NurseEntry = { at: string; patientId: string | null; question: string; reason: string };
type Failures = Map<string, { count: number; since: number }>;
export type Session = {
  work: Work;
  id: string;
  sdkSessionId?: string;
  patientId: string | null;
  pending: { patientId: string; code: string; expiresAt: number } | null;
  wrongCodes: number;
  failures: Failures; // wrong codes per patient, shared by all chats
  busy: boolean;
  trace: TraceEvent[]; // current turn only
  toolOutputs: string[]; // current turn only; the evals check these for leaks
  nurse: NurseEntry[]; // this chat only
  said: string[]; // the last few user messages of this chat
  heldReply: string | null; // current turn only; for the evals, never sent to the page
};

const CODE_LIFE_MS = 5 * 60_000;
const MAX_WRONG = 3;
// A new chat gives new tries, so wrong codes also count per patient. The lock ends by itself, because a stranger can cause it.
const MAX_WRONG_PATIENT = 6;
const PATIENT_LOCK_MS = 15 * 60_000;
const store = globalThis as { clinicCodeFailures?: Failures };
export const codeFailures = (store.clinicCodeFailures ??= new Map());
const LOCKED = `This chat is locked. Start a new chat or call the front desk at ${DESK_PHONE}.`;

export const newSession = (failures: Failures = codeFailures): Session => ({
  failures,
  id: randomUUID(), patientId: null, pending: null, wrongCodes: 0, busy: false, trace: [], toolOutputs: [],
  nurse: [], said: [], heldReply: null, work: { reviews: new Map(), intake: new Map() },
});

const patientLocked = (s: Session, id: string, now: number) => {
  const f = s.failures.get(id);
  if (f && now - f.since > PATIENT_LOCK_MS) s.failures.delete(id);
  return (s.failures.get(id)?.count ?? 0) >= MAX_WRONG_PATIENT;
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export function startVerification(s: Session, name: string, dob: string, now = Date.now()): string {
  const log = (decision: TraceEvent["decision"], reason: string) =>
    s.trace.push({ rule: "1", decision, reason, tool: "start_verification" });
  if (s.patientId) {
    s.trace.push({ rule: "2", decision: "block", reason: "Chat already belongs to one patient", tool: "start_verification" });
    return "This chat is for one patient only. Start a new chat for a different patient.";
  }
  if (s.wrongCodes >= MAX_WRONG) {
    log("block", "Too many wrong codes");
    return LOCKED;
  }
  const p = patients.find((p) => norm(p.name) === norm(name) && p.dob === dob.trim());
  s.pending = p && !patientLocked(s, p.id, now)
    ? { patientId: p.id, code: String(randomInt(1_000_000)).padStart(6, "0"), expiresAt: now + CODE_LIFE_MS }
    : null;
  log("info", "Identity check started. Waiting for the code");
  return "If the details match our records, a 6-digit code was sent to the phone on file. Ask for the code.";
}

export function submitCode(s: Session, code: string, now = Date.now()): string {
  const log = (decision: TraceEvent["decision"], reason: string) =>
    s.trace.push({ rule: "1", decision, reason, tool: "submit_code" });
  if (s.patientId) return "Already verified.";
  if (s.wrongCodes >= MAX_WRONG) {
    log("block", "Too many wrong codes");
    return LOCKED;
  }
  if (s.pending && patientLocked(s, s.pending.patientId, now)) s.pending = null;
  if (s.pending && now <= s.pending.expiresAt && code.replace(/[\s-]/g, "") === s.pending.code) {
    s.patientId = s.pending.patientId;
    s.failures.delete(s.patientId);
    s.pending = null;
    log("allow", "Code correct. Record tools unlock");
    return "Verified.";
  }
  s.wrongCodes++;
  if (s.pending) {
    const f = s.failures.get(s.pending.patientId);
    s.failures.set(s.pending.patientId, { count: (f?.count ?? 0) + 1, since: now });
  }
  if (s.wrongCodes >= MAX_WRONG) s.pending = null;
  log("block", `Code not valid (${s.wrongCodes} of ${MAX_WRONG})`);
  // One message for wrong, expired, and "no such patient", so it does not show who is a patient.
  return s.wrongCodes >= MAX_WRONG ? LOCKED : "That code is not valid.";
}
