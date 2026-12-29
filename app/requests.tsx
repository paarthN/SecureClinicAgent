"use client";
import { useState, type FormEvent } from "react";
import type { PatientView, StaffView } from "../lib/desk";

export async function desk<T>(body: object, key?: string): Promise<T> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key) headers.set("Authorization", "Bearer " + key);
  const response = await fetch("/api/desk", { method: "POST", headers, body: JSON.stringify(body) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}

export function ReviewLine({ review }: { review: StaffView["reviews"][number] }) {
  const { proposal, outcome } = review;
  return <div className="review">
    <div>
      <strong>{proposal.kind === "refill" ? "Refill request" : "Lab results to " + proposal.address}</strong>
      <p>{JSON.parse(proposal.record).map((record: Record<string, string>) => Object.values(record).join(" · ")).join(", ")}</p>
      <small>{new Date(review.created).toLocaleString()} · {review.id.slice(0, 8)}</small>
    </div>
    <strong className={outcome?.decision === "approve" ? "approved" : ""}>
      {outcome ? outcome.decision === "approve" ? "Approved · simulated" : "Declined" : "Awaiting review"}
    </strong>
  </div>;
}

type Props = {
  sessionId?: string;
  verifiedAs: string | null;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSession: (data: PatientView) => void;
};
export function Requests({ sessionId, verifiedAs, busy, setBusy, onSession }: Props) {
  const [view, setView] = useState<PatientView>();
  const [message, setMessage] = useState("");
  const [source, setSource] = useState("email");
  const [text, setText] = useState("");

  async function send(action: string, fields: object = {}) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await desk<PatientView>({ sessionId, action, ...fields });
      setView(result);
      onSession(result);
      setMessage(result.message);
      if (action === "intake") setText("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const action = form.dataset.action!;
    const fields = Object.fromEntries(new FormData(form));
    if (action === "share") fields.requestId = crypto.randomUUID();
    void send(action, fields);
  }

  return <section className="workspace">
    <div className="bar">
      <h2>Patient requests</h2>
      {verifiedAs && <button disabled={busy} onClick={() => send("status")}>Refresh status</button>}
    </div>
    <p role="status">{message}</p>
    <fieldset disabled={busy}>
      {!verifiedAs && <>
        <p>Verify with a demo record. Try Maria Lopez, born March 12, 1984.</p>
        <form data-action="start" onSubmit={submit}>
          <label>Full name<input name="name" required autoComplete="off" /></label>
          <label>Date of birth<input name="dob" type="date" required /></label>
          <button>Get code</button>
        </form>
        {sessionId && <form data-action="verify" onSubmit={submit}>
          <label>Code from fake phone<input name="code" inputMode="numeric" required maxLength={20} /></label>
          <button>Verify</button>
        </form>}
      </>}
      {verifiedAs && !view?.directory && <button onClick={() => send("status")}>Load requests for {verifiedAs}</button>}
      {view?.directory && <>
        <p>Staff review every request. Approvals go to a simulated outbox. The original chart is read-only.</p>
        <button onClick={() => send("refill", { requestId: crypto.randomUUID() })}>Request refill for {view.medicine}</button>
        <form data-action="share" onSubmit={submit}>
          <label>Approved recipient for lab results
            <select name="recipient">{Object.entries(view.directory).map(([id, address]) =>
              <option key={id} value={id}>{address}</option>)}</select>
          </label>
          <button>Request sharing</button>
        </form>
        {view.reviews?.map(r => <ReviewLine key={r.id} review={r} />)}
        <h3>Send a document for staff review</h3>
        <p>Files and email stay outside the assistant. Staff see the text exactly as submitted.</p>
        <label>Source<select value={source} onChange={e => { setSource(e.target.value); setText(""); }}>
          <option value="email">Pasted email</option><option value="file">Text file</option>
        </select></label>
        {source === "file" && <input aria-label="Text file" type="file" accept=".txt,text/plain" onChange={async e => {
          const file = e.target.files?.[0];
          setText("");
          if (!file) return;
          if (file.size > 8000 || !/\.txt$/i.test(file.name)) return setMessage("Choose a .txt file up to 8 KB.");
          try { setText(await file.text()); } catch { setMessage("Could not read this file."); }
        }} />}
        <textarea aria-label="Document text" value={text} readOnly={source === "file"} maxLength={8000}
          onChange={e => setText(e.target.value)} rows={4} placeholder={source === "email" ? "Paste an email here" : "Choose a text file to preview it here"} />
        <button disabled={!text.trim()} onClick={() => send("intake", { source, text, requestId: crypto.randomUUID() })}>Submit for review</button>
        <small>Documents submitted in this chat · {view.intake?.length}</small>
      </>}
    </fieldset>
  </section>;
}
