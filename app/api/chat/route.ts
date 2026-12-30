import { readBody } from "../../../lib/http";
import { appendEvent } from "../../../lib/audit";
import { z } from "zod";
import { runTurn } from "../../../lib/agent";
import { patients } from "../../../lib/data";
import { newSession } from "../../../lib/session";

import { sessions } from "../../../lib/desk";

const Body = z.object({ sessionId: z.string().optional(), message: z.string().trim().min(1).max(2000) });

export async function POST(req: Request) {
  const input = await readBody(req, 16 * 1024);
  if (input instanceof Response) return input;
  const body = Body.safeParse(input);
  if (!body.success) return Response.json({ error: "Type a message of 1 to 2000 characters." }, { status: 400 });
  const { sessionId, message } = body.data;
  const s = sessionId ? sessions.get(sessionId) : newSession();
  if (!s) return Response.json({ error: "This chat has ended. Start a new chat." }, { status: 410 });
  if (s.busy) return Response.json({ error: "Wait for the last reply." }, { status: 409 });
  sessions.set(s.id, s);
  s.busy = true;
  try {
    const start = performance.now();
    const { reply, error } = await runTurn(s, message);
    const id = appendEvent({
      actor: "agent", action: "turn",
      result: error ? "error" : s.trace.some(t => t.decision === "block") ? "blocked" : "allowed",
      elapsedMs: Math.round(performance.now() - start),
      rules: s.trace.map(t => t.rule + "/" + t.decision),
    });
    const nameOf = (id?: string | null) => patients.find((p) => p.id === id)?.name ?? null;
    return Response.json({
      sessionId: s.id, reply, trace: s.trace, verifiedAs: nameOf(s.patientId),
      nurse: s.nurse.map(({ at, question, reason }) => ({ at, question, reason })),
      phone: s.pending && { to: nameOf(s.pending.patientId), code: s.pending.code }, // demo only
    }, { headers: { "Cache-Control": "no-store", "X-Request-Id": id } });
  } finally {
    s.busy = false;
  }
}
