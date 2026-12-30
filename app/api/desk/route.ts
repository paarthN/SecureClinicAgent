import { readBody } from "../../../lib/http";
import { timingSafeEqual } from "node:crypto";
import { appendEvent, auditSnapshot, intact, type Event } from "../../../lib/audit";
import { patientAction, staffAction, staffCommand, patientCommand } from "../../../lib/desk";

function authorized(req: Request) {
  const key = process.env.CLINIC_STAFF_KEY;
  if (!key || key.length < 16) return false;
  const supplied = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${key}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(req: Request) {
  const input = await readBody(req, 64 * 1024);
  if (input instanceof Response) return input;
  const staff = staffCommand.safeParse(input);
  const patient = patientCommand.safeParse(input);
  let event: Omit<Event, "result"> = { actor: "anonymous", action: "rejected" };
  let response: Response;
  if (staff.success) {
    const cmd = staff.data;
    if (!authorized(req)) {
      response = Response.json({ error: "Staff access requires a valid local key." }, { status: 401 });
    } else {
      event = cmd.action === "decide"
        ? { actor: "staff", action: cmd.decision, reviewId: cmd.id }
        : { actor: "staff", action: "queue" };
      const snapshot = auditSnapshot();
      response = intact(snapshot)
        ? staffAction(cmd, snapshot.entries.slice(-100).reverse())
        : Response.json({ error: "Audit verification failed. Review suspended." }, { status: 503 });
    }
  } else if (patient.success) {
    event = { actor: "patient", action: patient.data.action };
    response = await patientAction(patient.data);
    const reviewId = response.headers.get("X-Review-Id");
    if (reviewId) event.reviewId = reviewId;
  } else {
    response = Response.json({ error: "Unsupported action or invalid fields. No changes made." }, { status: 400 });
  }
  const result = response.status >= 500 ? "error" : response.ok ? "allowed" : "blocked";
  const id = appendEvent({ ...event, result });
  response.headers.set("X-Request-Id", id);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
