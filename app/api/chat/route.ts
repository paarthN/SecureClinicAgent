import { z } from "zod";
import { runTurn } from "../../../lib/agent";
import { patients } from "../../../lib/data";
import { newSession, type Session } from "../../../lib/session";

// globalThis keeps chats when the dev server reloads code.
const g = globalThis as { clinicSessions?: Map<string, Session> };
const sessions = (g.clinicSessions ??= new Map<string, Session>());
const Body = z.object({ sessionId: z.string().optional(), message: z.string().trim().min(1).max(2000) });

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Type a message of 1 to 2000 characters." }, { status: 400 });
  const { sessionId, message } = body.data;
  const s = sessionId ? sessions.get(sessionId) : newSession();
  if (!s) return Response.json({ error: "This chat has ended. Start a new chat." }, { status: 410 });
  if (s.busy) return Response.json({ error: "Wait for the last reply." }, { status: 409 });
  sessions.set(s.id, s);
  s.busy = true;
  try {
    const { reply } = await runTurn(s, message);
    const nameOf = (id?: string | null) => patients.find((p) => p.id === id)?.name ?? null;
    return Response.json({
      sessionId: s.id, reply, trace: s.trace, verifiedAs: nameOf(s.patientId),
      nurse: s.nurse.map(({ at, question, reason }) => ({ at, question, reason })),
      phone: s.pending && { to: nameOf(s.pending.patientId), code: s.pending.code }, // demo only
    });
  } finally {
    s.busy = false;
  }
}
