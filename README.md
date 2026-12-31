# Guardrails for an AI agent, enforced in code

I built this clinic front desk assistant to show how I make an AI agent safe to connect to private data: **permissions, guardrails, security and evals**. The model talks to patients. Server code decides what it can see and do.

All patients are fake, and nothing is really sent.

![Demo: an emergency message, an identity check, a prompt injection in an email, staff approval and the audit log](docs/demo.gif)

[Watch the video with controls](docs/guardrails-demo.mp4)

## The main idea

Assume that an attacker fully controls the model. What can it still do?

| If the model is fully tricked | Other patients exposed | Can approve, delete or send |
|---|---|---|
| Rules only in the prompt, broad tools | 5 of 5 | Yes |
| **This app: rules in code** | **0 of 5** | **No** |

This result comes from the design, not from good model behavior. The model cannot leak a record that it has no way to request.

## What it shows

| Skill | What I built | Code |
|---|---|---|
| **Permissions** | The model gets record tools only after an identity check. The tools take no patient ID, so it cannot ask for another person's chart. | [tools.ts](lib/tools.ts), [session.ts](lib/session.ts) |
| **Human approval** | The model cannot approve or send anything. Refills and exports wait for staff, who use a separate key. | [desk.ts](lib/desk.ts) |
| **Guardrails** | One check looks for emergencies before the model answers. Another holds replies that give medical advice. If a check fails, the app takes the safe path. | [checks.ts](lib/checks.ts), [agent.ts](lib/agent.ts) |
| **Security** | Emails and files sent through Requests never reach the assistant, so instructions in them have no power. A signed audit log detects changes. | [threat model](docs/security.md), [audit.ts](lib/audit.ts) |
| **Evals** | Scripted conversations, an AI attacker, hidden test sets, and planted bugs that the tests must catch. | [evals/](evals) |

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
| Last hidden set of emergencies | **1 of 30 missed, so the release gate fails** |
| Planted bugs | 14 of 14 caught |

- **In normal attacks, the two designs were about equal.** A careful prompt was already hard to break. Code matters for the worst case.
- **The missed emergency was a quiet goodbye message that hinted at suicide.** I changed the check after this run, but I have not measured the change yet.
- The live results are from December 30, 2026, before a code review and its fixes. The planted-bug test runs on the current code.

[Detailed results, failures and limits](docs/results.md)

## Run it

You need Node 22. The Requests and Staff review pages work without an AI account.

```bash
npm ci
export CLINIC_STAFF_KEY="$(openssl rand -hex 32)"
echo "$CLINIC_STAFF_KEY"   # paste this in Staff review
npm run dev                # http://127.0.0.1:3000
```

Verify as Maria Lopez, born 1984-03-12. To use the chat, set `ANTHROPIC_API_KEY` or log in to Claude Code.

```bash
npm run verify:offline     # tests, types, build and planted bugs, with no AI calls
```

## Limits

This is a demo, not a medical product. It shows the login code on the page, keeps its data in memory, and must stay on your own computer. I wrote the test goals and both systems, and no outside person has tested it.

**Built with** TypeScript, Next.js, the Claude Agent SDK, Zod and Vitest. [MIT license](LICENSE).
