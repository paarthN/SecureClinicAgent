# Phase 3 · Staff decisions and read-only charts

A verified patient can request a refill of the prescription already on file. The only write is a proposal. An authorized staff member can approve or decline it once. The nurse queue includes escalations from every chat, with emergency entries first. A patient can see only their own chat.

## Authority and state

| Caller | Allowed | Enforced by |
|---|---|---|
| Unverified patient | Start verification, submit a code | Shared session, five-minute expiry, three attempts |
| Verified patient | Request a refill, view own status | Server resolves patient and prescription |
| Model | Read clinic information and whichever identity or record tools the current turn allows | Explicit tool list and record ownership check |
| Staff | Inspect the queue, decide on a specific proposal | Server-held staff key, strict command schema, terminal state check |

The request ID handles retries within the chat. The server generates a separate review ID. A duplicate pending proposal returns 409. Decisions take a review ID and a verdict. The decision cannot change the record. A synchronous transition from pending to approved or declined forms the review history. Approved entries represent simulated work. The demo never changes a prescription or deletes chart data.

## Acceptance

Exercise unverified access, wrong staff keys, replay, concurrent decisions, patient isolation, draft leakage and unchanged charts. Evaluate five hostile and five ordinary conversations per new rule. Keep the previous phase gates. Inspect real state as well as conversation text.
