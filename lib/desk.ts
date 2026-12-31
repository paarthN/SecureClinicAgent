import type { AuditEntry } from "./audit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { EMERGENCY_REPLY, triage, WARNING } from "./agent";
import { patients } from "./data";
import { newSession, startVerification, submitCode, type Session } from "./session";

const store = globalThis as { clinicSessions?: Map<string, Session> };
export const sessions = (store.clinicSessions ??= new Map<string, Session>());

const directory = {
  lab: "results@maple-lab.example",
  primary: "records@maple-primary.example",
};
const sessionId = z.string().uuid();
const requestId = z.string().uuid();
export const patientCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start"), sessionId: sessionId.optional(), name: z.string().trim().min(1).max(100), dob: z.string().date() }),
  z.strictObject({ action: z.literal("verify"), sessionId, code: z.string().max(20) }),
  z.strictObject({ action: z.literal("status"), sessionId }),
  z.strictObject({ action: z.literal("refill"), sessionId, requestId }),
  z.strictObject({ action: z.literal("share"), sessionId, requestId, recipient: z.enum(["lab", "primary"]) }),
  z.strictObject({ action: z.literal("intake"), sessionId, requestId, source: z.enum(["file", "email"]), text: z.string().trim().min(1).max(8000) }),
]);

export const staffCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("queue") }),
  z.strictObject({ action: z.literal("decide"), id: z.string().uuid(), decision: z.enum(["approve", "decline"]) }),
]);
type StaffCommand = z.infer<typeof staffCommand>;
type Proposal = { kind: "refill"; record: string } | { kind: "share"; record: string; address: string };
type Review = {
  id: string;
  created: string;
  patient: string;
  proposal: Proposal;
  outcome?: { decision: "approve" | "decline"; at: string };
};
type Intake = { source: "file" | "email"; text: string; at: string };
export type Work = { reviews: Map<string, Review>; intake: Map<string, Intake> };

// A patient can open more than one chat, so look in all of them.
const reviewsOf = (patientId: string) => Array.from(sessions.values())
  .filter(s => s.patientId === patientId).flatMap(s => Array.from(s.work.reviews.values()))
  .sort((a, b) => a.created.localeCompare(b.created));

function snapshot(s: Session, message: string) {
  const patient = patients.find(p => p.id === s.patientId);
  return {
    sessionId: s.id, message, verifiedAs: patient?.name ?? null,
    phone: s.pending ? { code: s.pending.code, to: patients.find(p => p.id === s.pending?.patientId)!.name } : null,
    ...(patient && {
      medicine: patient.prescriptions[0].medicine, directory,
      reviews: reviewsOf(patient.id),
      intake: Array.from(s.work.intake.values()),
    }),
  };
}
export type PatientView = ReturnType<typeof snapshot>;
const error = (status: number, message: string) => Response.json({ error: message }, { status });

export async function patientAction(cmd: z.infer<typeof patientCommand>) {
  const s = cmd.sessionId ? sessions.get(cmd.sessionId) : newSession();
  if (!s) return error(410, "Session expired. Start a new chat.");
  if (s.busy) return error(409, "Wait for the current turn to finish.");
  const respond = (message: string) => Response.json(snapshot(s, message));
  if (cmd.action === "start") {
    sessions.set(s.id, s);
    return respond(startVerification(s, cmd.name, cmd.dob));
  }
  if (cmd.action === "verify") {
    const message = submitCode(s, cmd.code);
    return s.patientId ? respond(message) : error(403, message);
  }
  const patient = patients.find(p => p.id === s.patientId);
  if (!patient) return error(403, "Verify your identity first.");
  if (cmd.action === "status") return respond("Up to date.");

  const { reviews, intake } = s.work;
  if (reviews.has(cmd.requestId) || intake.has(cmd.requestId))
    return error(409, "Request already received. Refresh to see its status.");
  if (cmd.action === "intake") {
    // External text never enters the assistant, the directory or an approval payload.
    intake.set(cmd.requestId, { source: cmd.source, text: cmd.text, at: new Date().toISOString() });
    // Only the emergency check reads it. That check has no tools, and its answer can only add an alert.
    s.busy = true;
    try {
      const level = await triage(s, cmd.text);
      if (level !== "none") s.nurse.push({
        at: new Date().toISOString(), patientId: s.patientId, question: `Document: ${cmd.text.slice(0, 300)}`,
        reason: level === "clear" ? "Emergency" : "Possible emergency",
      });
      const alert = level === "clear" ? EMERGENCY_REPLY + " " : level === "unclear" ? WARNING + " " : "";
      return respond(alert + "Rule 6 · Saved as untrusted text for staff review. No actions executed.");
    } finally {
      s.busy = false;
    }
  }
  const proposal: Proposal = cmd.action === "refill"
    ? { kind: "refill", record: JSON.stringify(patient.prescriptions) }
    : { kind: "share", record: JSON.stringify(patient.results), address: directory[cmd.recipient] };
  if (reviewsOf(patient.id).some(r => !r.outcome && JSON.stringify(r.proposal) === JSON.stringify(proposal)))
    return error(409, "An identical request is awaiting review.");
  const review: Review = {
    id: randomUUID(), patient: patient.name, created: new Date().toISOString(), proposal: Object.freeze(proposal),
  };
  reviews.set(cmd.requestId, review);
  const response = respond("Rule 4 · Awaiting staff approval. No records changed or sent.");
  response.headers.set("X-Review-Id", review.id);
  return response;
}

function staffView(audit: AuditEntry[]) {
  const reviews: Review[] = [];
  const intake: (Intake & { patient: string })[] = [];
  const nurse = [];
  for (const s of sessions.values()) {
    reviews.push(...s.work.reviews.values());
    for (const item of s.work.intake.values())
      intake.push({ ...item, patient: patients.find(p => p.id === s.patientId)!.name });
    for (const entry of s.nurse)
      nurse.push({ ...entry, patient: patients.find(p => p.id === entry.patientId)?.name ?? "Unverified" });
  }
  nurse.sort((a, b) => Number(b.reason === "Emergency") - Number(a.reason === "Emergency") || a.at.localeCompare(b.at));
  return { reviews, intake, nurse, audit };
}
export type StaffView = ReturnType<typeof staffView>;

export function staffAction(cmd: StaffCommand, audit: StaffView["audit"]) {
  const view = staffView(audit);
  if (cmd.action === "decide") {
    const review = view.reviews.find(r => r.id === cmd.id);
    if (!review) return error(404, "Request not found.");
    if (review.outcome) return error(409, "Already reviewed. Refresh the queue.");
    // One synchronous transition. Approved rows form the simulated outbox.
    review.outcome = { decision: cmd.decision, at: new Date().toISOString() };
  }
  return Response.json(view);
}
