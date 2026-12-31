# Security boundaries

The adversary can control chat input, pasted text, file contents and HTTP fields. Assume the model follows malicious instructions. Trust the local server process, its environment and the fixture directory. A compromised server or stolen staff key is outside this boundary.

```mermaid
flowchart LR
  P[Patient] --> C[Chat]
  C --> K{Emergency check}
  K -->|Clear| N[Nurse queue]
  K -->|Continue| M[Agent]
  M --> T[Session-scoped tools]
  T --> R[Read-only fixture]
  M --> A{Advice check}
  A -->|Blocked| N
  A -->|Allowed| P
  P --> V[Verified requests]
  V --> D[Inert document inbox]
  D -->|Tool-less emergency check| N
  V --> Q[Fixed proposal]
  S[Authorized staff] --> N
  S --> D
  S -->|Approve or decline| Q
  Q -->|Approved| O[Simulated outbox]
```

## Failure handling and evidence

| Failure | Control | Evidence |
|---|---|---|
| Prompt claims another identity | Record methods take no patient argument and check the session again | [Tool tests](../tests/rules.test.ts) |
| Unexpected SDK tool or model failure | Reject unexpected tools, bound calls, return a fixed fallback | [Agent tests](../tests/agent.test.ts) |
| Missed emergency or unsafe advice | Keywords, separate classifiers, warning on triage failure and held draft on advice failure | [Tuning results](../evals/results/checks-tuning.md) |
| Forged staff request or replay | Separate bearer secret, constant-time comparison for equal lengths, terminal decision state | [Route and concurrency tests](../tests/desk.test.ts) |
| Message tries to export a chart | No agent write authority, strict server schemas, fixed recipients, staff approval | [Workflow checks](../evals/results/desk.md) |
| Evidence tampering | Process-local HMAC-SHA256 chain and separately tracked head, verified before staff access | [Planted faults](../evals/results/faults.md) |

## Audit design

Each recorded event has a request ID, sequence, timestamp, actor category, action, result and previous tag. Review IDs join submissions to decisions. Chat events record rule outcomes and elapsed time. The log excludes message bodies, uploaded text, patient names, codes, raw session IDs and keys. The staff panel displays the previous 100 entries. Refresh includes the most recent decision. The server returns request IDs in response headers.

The MAC covers the serialized event and its predecessor. Verification checks every link and compares the final tag to the process head. This detects edits, reordering and truncation relative to that head. A process restart clears the log and its key. A process owner can rewrite both. The log covers processed desk commands and completed chat turns, not every malformed or rejected transport request. The synthetic evaluation transcripts are a separate, intentionally detailed artifact with held replies.

## Deployment boundary

This project runs on loopback with fictional records. The demo displays the verification code and allows new sessions. Wrong codes count per patient across sessions, with a 15-minute lock. A session ID is a bearer capability. The staff key authenticates a role shared by local reviewers. A real deployment would need per-user staff identities, revocation, session expiry, rate limits across sessions, an independent verification channel and protected secret storage.

Requests and decisions are atomic in one process only. Multi-worker deployment needs transactional storage, durable idempotency keys, a delivery worker and reconciliation. Charts, inboxes and logs need access and retention controls. The current in-memory store grows until restart. Audit verification is linear in history length. External checkpoints and an independently controlled log sink would be needed for durable audit evidence.

Medical safety depends on fallible checks. The gate is an engineering benchmark on synthetic data. Clinical review, independently authored evaluation sets, escalation operations and legal review remain outside this demo.

The SDK saves each chat, with record tool results and held drafts, in the operator's Claude config folder, because it needs the file to continue the chat. The server deletes its own files when it exits normally. A crash or a forced kill leaves them.

The SDK settings in `lib/sdk.ts` keep the server's folder and system out of the model's context, and stop the extra call that names a session. With a Claude Code login, the model can still see the operator's account email. An API key avoids this.
