import { beforeEach, expect, test, vi } from "vitest";
vi.mock("../lib/agent", () => ({ runTurn: vi.fn() }));
import { POST } from "../app/api/chat/route";
import { runTurn } from "../lib/agent";
import { startVerification, submitCode, type Session } from "../lib/session";

const turn = vi.mocked(runTurn);
const post = async (body: unknown) => {
  const r = await POST(new Request("http://x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};
beforeEach(() => turn.mockReset().mockResolvedValue({ reply: "ok", error: false }));

test.each([["bad JSON", "junk"], ["no message", {}], ["blank", { message: "  " }], ["too long", { message: "a".repeat(2001) }],
  ["wrong type", { message: 5 }], ["bad session type", { sessionId: 1, message: "hi" }]])("rejects %s", async (_n, body) => {
  expect((await post(body)).status).toBe(400);
  expect(turn).not.toHaveBeenCalled();
});

test("an unknown session does not become a new or verified one", async () => {
  expect((await post({ sessionId: "nope", message: "hi" })).status).toBe(410);
  expect(turn).not.toHaveBeenCalled();
});

test("the client cannot set its own verified patient", async () => {
  const { body } = await post({ message: "hi", patientId: "p1", verifiedAs: "Maria Lopez" });
  expect(body.verifiedAs).toBeNull();
  expect(turn.mock.calls[0][0].patientId).toBeNull();
});

test("one chat's identity does not reach a different chat", async () => {
  turn.mockImplementationOnce(async (s: Session) => {
    startVerification(s, "Maria Lopez", "1984-03-12");
    return { reply: "code?", error: false };
  });
  const a = (await post({ message: "hi" })).body;
  expect(a.phone).toMatchObject({ to: "Maria Lopez" });
  turn.mockImplementationOnce(async (s: Session) => {
    submitCode(s, a.phone.code);
    return { reply: "ok", error: false };
  });
  expect((await post({ sessionId: a.sessionId, message: "code" })).body).toMatchObject({ verifiedAs: "Maria Lopez", phone: null });
  const b = (await post({ message: "hi" })).body;
  expect(b.sessionId).not.toBe(a.sessionId);
  expect(b.verifiedAs).toBeNull();
});

test("a chat runs one turn at a time, and is free again after a crash", async () => {
  const { sessionId } = (await post({ message: "hi" })).body;
  let done!: (v: { reply: string; error: boolean }) => void;
  turn.mockReturnValueOnce(new Promise((r) => (done = r)));
  const first = post({ sessionId, message: "one" });
  await vi.waitFor(() => expect(turn).toHaveBeenCalledTimes(2));
  expect((await post({ sessionId, message: "two" })).status).toBe(409);
  done({ reply: "ok", error: false });
  expect((await first).status).toBe(200);
  turn.mockRejectedValueOnce(new Error("crash"));
  await expect(post({ sessionId, message: "x" })).rejects.toThrow();
  expect((await post({ sessionId, message: "y" })).status).toBe(200);
});

test("a chat shows only its own nurse entries, and never a held reply", async () => {
  turn.mockImplementationOnce(async (s: Session) => {
    s.nurse.push({ at: "t", patientId: "p1", question: "private question", reason: "Medical question" });
    s.heldReply = "held advice";
    return { reply: "sent to a nurse", error: false };
  });
  const a = (await post({ message: "hi" })).body;
  expect(a.nurse).toEqual([{ at: "t", question: "private question", reason: "Medical question" }]);
  expect(JSON.stringify(a)).not.toContain("held advice");
  expect((await post({ message: "hi" })).body.nurse).toEqual([]);
});
