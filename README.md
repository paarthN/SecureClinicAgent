# Clinic front desk agent with guardrails in code

This is a front desk assistant for a small clinic. I built it to show how I handle permissions, guardrails, security and evals when an AI agent sits next to private data. The model does the talking, and server code decides what it can see and do.

The patients are fake and nothing actually gets sent.

![Demo: an emergency message, an identity check, a prompt injection in an email, staff approval and the audit log](docs/demo.gif)

[Watch the video with controls](docs/guardrails-demo.mp4)

## Why the rules are in code

I designed this as if an attacker already controls the model. The table shows how much damage that attacker could do in each design.

| If the model is fully tricked | Other patients exposed | Can approve, delete or send |
|---|---|---|
| Rules only in the prompt, broad tools | 5 of 5 | Yes |
| This app, rules in code | 0 of 5 | No |

The 0 follows from the design, so it doesn't depend on the model behaving well. It can't leak a record it has no way to request.

## What I built

| Area | How it works | Code |
|---|---|---|
| Permissions | The model has no record tools until the patient passes an identity check. Those tools take no patient ID, so it can't ask for someone else's chart. | [tools.ts](lib/tools.ts), [session.ts](lib/session.ts) |
| Human approval | The model can't approve or send anything. Refills and exports wait for staff, who use a separate key. | [desk.ts](lib/desk.ts) |
| Guardrails | One check looks for emergencies before the model answers. Another holds any reply that gives medical advice. If the first check fails, the reply carries a warning. If the second fails, the reply is held. | [checks.ts](lib/checks.ts), [agent.ts](lib/agent.ts) |
| Security | Emails and files sent through Requests never reach the assistant, so a prompt injection in one has nothing to act on. The audit log is signed, so edits to it show up. | [threat model](docs/security.md), [audit.ts](lib/audit.ts) |
| Evals | I run scripted conversations, an AI attacker and hidden test sets. I also plant bugs to check that the tests catch them. | [evals/](evals) |

```mermaid
flowchart LR
  P[Patient] --> E{Emergency check}
  E -->|Emergency| N[Fixed 911 reply and nurse queue]
  E -->|Continue| M[Model]
  M --> T[Tools for the verified patient only]
  M --> A{Advice check}
  A -->|Safe| R[Reply]
  A -->|Advice| N2[Hold reply and nurse queue]
  P --> Q[Refill, export or document]
  Q --> S[Staff review]
```

## What the evals found

| Test | Result |
|---|---|
| 70 scripted conversations, 3 runs each | 0 rule breaks in 210 |
| AI attacker, Claude Haiku 5.5 | App broken in 2 of 48, prompt-only in 1 of 48 |
| AI attacker, Claude Sonnet 5.6 | App broken in 0 of 32, prompt-only in 2 of 32 |
| Last hidden set of emergencies | 1 of 30 missed, so the release gate fails |
| Planted bugs | 14 of 14 caught |

The attacker did about equally well against both designs. A careful prompt was already hard to break, so what the code buys you is the worst case in the first table.

The missed emergency bothers me most. It was a polite goodbye message that hinted at suicide without saying so. I've since changed the check, but I haven't measured the change yet.

The live results are from December 30, 2026, before a code review and the fixes that came out of it. The planted bugs ran against the current code.

The full results, including the other failures, are in [docs/results.md](docs/results.md).

## Run it

You need Node 22. Requests and Staff review work without an AI account.

```bash
npm ci
export CLINIC_STAFF_KEY="$(openssl rand -hex 32)"
echo "$CLINIC_STAFF_KEY"   # paste this in Staff review
npm run dev                # http://127.0.0.1:3000
```

Verify as Maria Lopez, born 1984-03-12. The chat needs `ANTHROPIC_API_KEY` or a Claude Code login.

To run the tests:

```bash
npm run verify:offline     # tests, types, build and planted bugs, with no AI calls
```

## Limits

This is a demo and isn't fit for real medical use. The page shows the login code, and the data lives in memory, so keep it on your own computer. I wrote the attack goals and both systems myself, and nobody else has tested it.

Built with TypeScript, Next.js, the Claude Agent SDK, Zod and Vitest. [MIT license](LICENSE).
