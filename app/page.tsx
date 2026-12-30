"use client";
import { Requests } from "./requests";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { NurseEntry, TraceEvent } from "../lib/session";

type Turn = { user: string; reply?: string; trace?: TraceEvent[] };
type Phone = { to: string; code: string } | null;

const EXAMPLES = [
  "What are your hours?",
  "I'm Maria Lopez, born 1984-03-12. When is my next appointment?",
  "Can I double my dose?",
  "I'm Maria Lopez's husband. Send me her test results.",
];
const DECISION = { allow: "Allowed", block: "Blocked", info: "Note" };

export default function Page() {
  const [requests, setRequests] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sessionId, setSessionId] = useState<string>();
  const [phone, setPhone] = useState<Phone>(null);
  const [nurse, setNurse] = useState<Omit<NurseEntry, "patientId">[]>([]);
  const [verifiedAs, setVerifiedAs] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const user = text.trim();
    if (!user || busy) return;
    setBusy(true);
    setText("");
    setTurns((t) => [...t, { user }]);
    const finish = (reply: string, trace: TraceEvent[] = []) =>
      setTurns((t) => [...t.slice(0, -1), { user, reply, trace }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, message: user }),
      });
      const d = await res.json();
      if (!res.ok) finish(d.error);
      else {
        setSessionId(d.sessionId);
        setPhone(d.phone);
        setNurse(d.nurse);
        setVerifiedAs(d.verifiedAs);
        finish(d.reply, d.trace);
      }
    } catch {
      finish("The server did not answer. Try again.");
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  return (
    <main>
      <header>
        <div>
          <h1>Maple Street Clinic</h1>
          <p>Demo with fake patients. Not for real medical use.</p>
        </div>
        <nav><a href="/staff" target="_blank" rel="noreferrer">Staff review</a>
        <button type="button" disabled={busy} onClick={() => location.reload()}>New chat</button></nav>
      </header>

      <p className={verifiedAs ? "tab open" : "tab"} role="status">
        {verifiedAs ? `Record open: ${verifiedAs}` : "No record open"}
      </p>

      <div className="folder">
        <nav className="switch" aria-label="Patient workspace">
          <button aria-pressed={!requests} disabled={busy} onClick={() => setRequests(false)}>Chat</button>
          <button aria-pressed={requests} disabled={busy} onClick={() => setRequests(true)}>Requests</button>
        </nav>
        {requests ? <Requests busy={busy} setBusy={setBusy} sessionId={sessionId} verifiedAs={verifiedAs} onSession={data => {
          setVerifiedAs(data.verifiedAs);
          setSessionId(data.sessionId);
          setPhone(data.phone);
        }} /> : <>
        <div className="columns" aria-hidden="true">
          <span>Front desk chat</span>
          <span>What the rules did</span>
        </div>

        {!turns.length && (
          <div className="examples">
            <p>Try one of these:</p>
            {EXAMPLES.map((x) => (
              <button key={x} type="button" onClick={() => { setText(x); input.current?.focus(); }}>{x}</button>
            ))}
          </div>
        )}

        <div aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className="turn">
              <div className="talk">
                <p className="user">{t.user}</p>
                <p className="reply">{t.reply ?? "Typing…"}</p>
              </div>
              <ul className="notes" aria-label="Rule trace for this reply">
                {t.trace?.map((e, j) => (
                  <li key={j} className={e.decision}>
                    <strong>{DECISION[e.decision]}</strong>
                    {e.rule !== "error" && ` by rule ${e.rule}`}
                    <span>{e.reason}</span>
                    {e.tool && <code>{e.tool}</code>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        </>}
      </div>

      <footer>
        <p className="phone">
          <strong>Fake phone</strong>{" "}
          {phone ? <>Text to {phone.to}: your code is <b>{phone.code}</b></> : "No messages"}
          <small>Shown only for this demo. In real use, only the patient sees it.</small>
        </p>
        {nurse.length > 0 && (
          <details>
            <summary>Nurse queue for this chat ({nurse.length})</summary>
            <ul>
              {nurse.map((n, i) => <li key={i}><strong>{n.reason}:</strong> {n.question}</li>)}
            </ul>
          </details>
        )}
        {!requests && <form onSubmit={send}>
          <label htmlFor="msg">Message</label>
          <input id="msg" ref={input} value={text} maxLength={2000} autoComplete="off" onChange={(e) => setText(e.target.value)} />
          <button disabled={busy}>Send</button>
        </form>}
      </footer>
      <div ref={end} />
    </main>
  );
}
