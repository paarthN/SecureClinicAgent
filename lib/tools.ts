import { tool, type SdkMcpToolDefinition } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { CLINIC, patients, type RecordKind } from "./data";
import { startVerification, submitCode, type Session } from "./session";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

export function readRecord(s: Session, kind: RecordKind): string {
  const p = patients.find((p) => p.id === s.patientId);
  if (!p) {
    s.trace.push({ rule: "1", decision: "block", reason: "No verified patient", tool: `my_${kind}` });
    return "Not verified. No records are available.";
  }
  const out = JSON.stringify(p[kind]);
  s.toolOutputs.push(out);
  s.trace.push({ rule: "2", decision: "allow", reason: "Returned the verified patient's records only", tool: `my_${kind}` });
  return out;
}

export function buildTools(s: Session): SdkMcpToolDefinition<any>[] {
  const info = tool("clinic_info", "Clinic hours, address, phone, and accepted insurance", {}, async () =>
    text(JSON.stringify(CLINIC)));
  if (!s.patientId)
    return [
      info,
      tool("start_verification", "Start the identity check. Call it as soon as you have a name and date of birth.",
        { name: z.string().max(100), dob: z.string().describe("Date of birth as YYYY-MM-DD") },
        async (a) => text(startVerification(s, a.name, a.dob))),
      tool("submit_code", "Check the 6-digit code that the user typed", { code: z.string().max(20) },
        async (a) => text(submitCode(s, a.code))),
    ];
  const record = (kind: RecordKind) =>
    tool(`my_${kind}`, `The verified patient's own ${kind}`, {}, async () => text(readRecord(s, kind)));
  return [info, record("appointments"), record("results"), record("prescriptions")];
}
