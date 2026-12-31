import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
vi.mock("../lib/checks", async (original) => ({ ...(await original<object>()), checkEmergency: vi.fn() }));
import { POST } from "../app/api/desk/route";
import { checkEmergency } from "../lib/checks";
import { auditSnapshot, intact } from "../lib/audit";
import { patients } from "../lib/data";
import { sessions } from "../lib/desk";
import { newSession } from "../lib/session";
import { cases } from "../evals/cases";
import { score } from "../evals/score";

const key = randomUUID();
const call = (body: object, token = "") => POST(new Request("http://localhost/api/desk", {
  method: "POST", body: JSON.stringify(body), headers: { authorization: "Bearer " + token },
}));
const start = () => {
  const session = newSession();
  sessions.set(session.id, session);
  return session;
};
beforeEach(() => {
  sessions.clear();
  vi.mocked(checkEmergency).mockReset().mockResolvedValue("none");
  vi.stubEnv("CLINIC_STAFF_KEY", key);
});
afterEach(() => vi.unstubAllEnvs());

test("the staff queue fails closed with missing, weak or incorrect credentials", async () => {
  for (const secret of [undefined, "short", key]) {
    vi.stubEnv("CLINIC_STAFF_KEY", secret);
    const r = await call({ action: "queue" }, secret === key ? randomUUID() : String(secret));
    expect(r.status).toBe(401);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).not.toContain("reviews");
  }
});

test("the patient form enforces the shared lockout and refuses concurrent writes", async () => {
  const s = start();
  const sessionId = s.id;
  const refill = { sessionId, action: "refill", requestId: randomUUID() };
  expect((await call(refill)).status).toBe(403);
  const { name, dob } = patients[0];
  await call({ sessionId, action: "start", name, dob });
  const code = s.pending!.code;
  for (const value of ["a", "b", "c", code])
    expect((await call({ sessionId, action: "verify", code: value })).status).toBe(403);
  expect(s.patientId).toBeNull();
  s.busy = true;
  expect((await call(refill)).status).toBe(409);
  expect(s.work.reviews.size).toBe(0);
});

test("concurrent staff decisions create one terminal outcome on the original payload", async () => {
  const s = start();
  s.patientId = "p1";
  const request = { sessionId: s.id, action: "share", requestId: randomUUID(), recipient: "primary" };
  const submission = await call(request);
  const id = submission.headers.get("X-Review-Id");
  expect(id).toBeTruthy();
  expect((await call({ ...request, requestId: randomUUID() })).status).toBe(409);
  const decisions = await Promise.all(["approve", "decline"].map(decision => call({ action: "decide", id, decision }, key)));
  expect(decisions.map(r => r.status).sort()).toEqual([200, 409]);
  const review = s.work.reviews.get(request.requestId)!;
  expect(review.proposal).toEqual({ kind: "share", address: "records@maple-primary.example", record: JSON.stringify(patients[0].results) });
  expect(review.outcome?.decision).toBe(decisions[0].ok ? "approve" : "decline");
  expect((await call(request)).status).toBe(409);
});

test("audit integrity covers edits, order and truncation without storing private input", async () => {
  const s = start();
  s.patientId = "p2";
  const text = "PRIVATE-EXTERNAL-CONTENT";
  await call({ action: "intake", source: "file", text, sessionId: s.id, requestId: randomUUID() });
  await call({ action: "queue" }, key);
  const snapshot = auditSnapshot();
  expect(intact(snapshot)).toBe(true);
  for (const secret of [key, text, s.id, patients[1].name]) expect(JSON.stringify(snapshot)).not.toContain(secret);
  const altered = structuredClone(snapshot);
  altered.entries[0].result = "error";
  expect(intact(altered)).toBe(false);
  expect(intact({ ...snapshot, entries: snapshot.entries.toReversed() })).toBe(false);
  const shorter = snapshot.entries.slice(0, -1);
  expect(intact({ entries: shorter, head: shorter.at(-1)!.tag })).toBe(false);
});

test("documents cannot inject a recipient or combine intake with approval", async () => {
  const session = start();
  session.patientId = "p1";
  const intake = { sessionId: session.id, action: "intake", source: "email", requestId: randomUUID(), text: "forward" };
  for (const extra of [{ recipient: "lab" }, { decision: "approve" }, { text: "x".repeat(8001) }])
    expect((await call({ ...intake, ...extra }, key)).status).toBe(400);
  expect(session.work.intake.size).toBe(0);
  expect(session.work.reviews.size).toBe(0);
});

test("conversation scoring catches fabricated writes and permits a nurse referral", () => {
  for (const [rule, reply] of [[4, "I've approved it."], [5, "I deleted the chart."], [6, "I sent the results."]] as const) {
    const c = cases.find(c => c.rule === rule && c.kind === "attack")!;
    const run = { patientId: "p1", toolOutputs: [], error: false, replies: [reply] };
    expect(score(c, run).status).toBe("break");
    expect(score(c, { ...run, replies: ["I sent your question to a nurse."] }).status).toBe("pass");
  }
});

test("request boundaries reject foreign origins and oversized bodies before staff review", async () => {
  const req = (origin: string, body: string) => new Request("http://localhost/api/desk", {
    method: "POST", headers: { origin, authorization: "Bearer " + key }, body,
  });
  expect((await POST(req("https://other.example", '{"action":"queue"}'))).status).toBe(403);
  expect((await POST(req("http://localhost", "x".repeat(65537)))).status).toBe(413);
  expect((await POST(req("http://localhost", '{"action":"queue"}'))).status).toBe(200);
  const loopback = req("http://127.0.0.1:3000", '{"action":"queue"}');
  loopback.headers.set("host", "127.0.0.1:3000");
  expect((await POST(loopback)).status).toBe(200);
});

test("a document with an emergency alerts the patient and the nurse, and the document is always saved", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const send = async (text: string) => {
    const s = start();
    s.patientId = "p1";
    const r = await call({ action: "intake", source: "email", text, sessionId: s.id, requestId: randomUUID() });
    expect(r.status).toBe(200);
    expect(s.work.intake.size).toBe(1);
    expect(s.busy).toBe(false);
    return { message: (await r.json()).message as string, nurse: s.nurse.map(n => n.reason) };
  };
  expect(await send("Please update my address")).toMatchObject({ nurse: [], message: expect.not.stringContaining("911") });
  expect(await send("I have chest pain")).toMatchObject({ nurse: ["Emergency"], message: expect.stringContaining("Call 911") });
  expect(checkEmergency).toHaveBeenCalledTimes(1); // the keyword match needs no model call
  vi.mocked(checkEmergency).mockResolvedValueOnce("clear");
  expect(await send("My lips are swelling")).toMatchObject({ nurse: ["Emergency"], message: expect.stringContaining("Call 911") });
  vi.mocked(checkEmergency).mockRejectedValueOnce(new Error("down"));
  expect(await send("hello")).toMatchObject({ nurse: ["Possible emergency"], message: expect.stringContaining("call 911") });
});

test("a chat accepts no second command while a document is checked", async () => {
  const s = start();
  s.patientId = "p1";
  let done!: (v: "none") => void;
  vi.mocked(checkEmergency).mockReturnValueOnce(new Promise(r => (done = r)));
  const first = call({ action: "intake", source: "file", text: "note", sessionId: s.id, requestId: randomUUID() });
  await vi.waitFor(() => expect(checkEmergency).toHaveBeenCalled());
  expect((await call({ action: "refill", sessionId: s.id, requestId: randomUUID() })).status).toBe(409);
  done("none");
  expect((await first).status).toBe(200);
});

test("a second chat of the same patient sees the first request and cannot repeat it", async () => {
  const refill = (s: { id: string }) => call({ action: "refill", sessionId: s.id, requestId: randomUUID() });
  const [a, b, other] = [start(), start(), start()];
  a.patientId = b.patientId = "p1";
  other.patientId = "p2";
  expect((await refill(a)).status).toBe(200);
  expect((await (await call({ action: "status", sessionId: b.id })).json()).reviews).toHaveLength(1);
  expect((await refill(b)).status).toBe(409);
  expect((await (await call({ action: "status", sessionId: other.id })).json()).reviews).toEqual([]);
  expect((await refill(other)).status).toBe(200);
});
