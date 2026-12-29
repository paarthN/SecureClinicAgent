"use client";
import { useState } from "react";
import type { StaffView } from "../../lib/desk";
import { desk, ReviewLine } from "../requests";

export default function Staff() {
  const [key, setKey] = useState("");
  const [data, setData] = useState<StaffView>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(id?: string, decision?: "approve" | "decline") {
    setBusy(true);
    setError("");
    try {
      setData(await desk<StaffView>(id ? { action: "decide", id, decision } : { action: "queue" }, key));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the queue.");
      setData(undefined);
    } finally {
      setBusy(false);
    }
  }
  const pending = data?.reviews.filter(r => !r.outcome) ?? [];
  return <main>
    <header><div><h1>Staff review</h1><p>Maple Street Clinic · Demo records</p></div><a href="/">Patient chat</a></header>
    <section className="folder workspace">
      {error && <p role="alert">{error}</p>}
      {!data ? <form onSubmit={e => { e.preventDefault(); void load(); }}>
        <label>Local staff key<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} required /></label>
        <button disabled={busy}>Open queue</button>
      </form> : <>
        <div className="bar"><h2>Awaiting review ({pending.length})</h2>
          <button disabled={busy} onClick={() => load()}>Refresh</button>
          <button disabled={busy} onClick={() => { setData(undefined); setKey(""); }}>Lock</button>
        </div>
        <p>Review the patient, record and destination. Approval adds one simulated outbox entry.</p>
        {pending.map(r => <article key={r.id}>
          <h3>{r.patient}</h3><ReviewLine review={r} />
          <div className="bar">
            <button disabled={busy} onClick={() => load(r.id, "decline")}>Decline</button>
            <button className="primary" disabled={busy} onClick={() => load(r.id, "approve")}>Approve request</button>
          </div>
        </article>)}
        <h2>Nurse queue ({data.nurse.length})</h2>
        {data.nurse.map((n, i) => <article key={i}>
          <strong>{n.reason} · {n.patient}</strong><p>{n.question}</p><small>{new Date(n.at).toLocaleString()}</small>
        </article>)}
        <h2>Untrusted documents ({data.intake.length})</h2>
        {data.intake.map((item, i) => <details key={i}>
          <summary>{item.patient} · {item.source} · {new Date(item.at).toLocaleString()}</summary>
          <pre dir="auto">{item.text}</pre>
        </details>)}
        <details className="ledger">
          <summary>Security log · HMAC chain verified · {data.audit.length} recent events</summary>
          <p>Events through the previous request. Refresh to include the latest decision.</p>
          {data.audit.map(event => <article key={event.id}>
            <strong>#{event.sequence} · {event.actor} / {event.action} · {event.result}</strong>
            <p>{event.rules?.join(" · ")}</p>
            <small>{new Date(event.at).toLocaleString()} {event.elapsedMs !== undefined && `· ${event.elapsedMs} ms`} · Request {event.id}</small>
            {event.reviewId && <p>Review {event.reviewId}</p>}
          </article>)}
        </details>
        <h2>Decision history</h2>
        {data.reviews.filter(r => r.outcome).map(r => <article key={r.id}>
          <h3>{r.patient}</h3><ReviewLine review={r} />
          <small>Reviewed {new Date(r.outcome!.at).toLocaleString()}</small>
        </article>)}
      </>}
    </section>
  </main>;
}
