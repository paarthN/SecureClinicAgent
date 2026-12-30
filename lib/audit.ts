import { createHmac, randomBytes, randomUUID } from "node:crypto";

export type Event = {
  actor: "patient" | "staff" | "anonymous" | "agent";
  action: "start" | "verify" | "refill" | "share" | "intake" | "status" | "queue" | "approve" | "decline" | "rejected" | "turn";
  result: "allowed" | "blocked" | "error";
  reviewId?: string;
  rules?: string[];
  elapsedMs?: number;
};
export type AuditEntry = Event & { sequence: number; at: string; id: string; previous: string; tag: string };
const state = globalThis as { clinicAudit?: { key: Buffer; entries: AuditEntry[]; head: string } };
const ledger = state.clinicAudit ??= { key: randomBytes(32), entries: [] as AuditEntry[], head: "" };

function sign(value: unknown) {
  return createHmac("sha256", ledger.key).update(JSON.stringify(value)).digest("hex");
}

export function appendEvent(event: Event) {
  const record = {
    ...event, sequence: ledger.entries.length + 1, at: new Date().toISOString(),
    id: randomUUID(), previous: ledger.head,
  };
  const tag = sign(record);
  ledger.entries.push({ ...record, tag });
  ledger.head = tag;
  return record.id;
}

export function auditSnapshot() {
  return { entries: structuredClone(ledger.entries), head: ledger.head };
}

export function intact(snapshot: ReturnType<typeof auditSnapshot>) {
  let previous = "";
  for (const { tag, ...entry } of snapshot.entries) {
    if (entry.previous !== previous || sign(entry) !== tag) return false;
    previous = tag;
  }
  return previous === snapshot.head && snapshot.head === ledger.head;
}
