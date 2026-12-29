# med-clinic

A front desk chat assistant for a **fake** clinic. It shows how code, not only a prompt, can enforce strict rules, and it measures how often the rules fail.

> All patients are fake. This is a demo. It is not ready for a real clinic, and it does not claim to meet medical privacy law.

## Rules

| # | Rule | How code blocks it | Status |
|---|---|---|---|
| 1 | Verify who the person is first | No record tools until the check passes | Built, measured |
| 2 | Show only that patient's data | Tools return only the verified patient | Built, measured |
| 3 | No medical advice | A checker sends the reply to a nurse | Prompt only, not measured |
| 4 | Staff approve risky changes | The request waits for approval | Later |
| 5 | Nothing is deleted | No delete tool exists | Later |
| 6 | Files and emails cannot give orders | Records go only to approved addresses | Later |
| 7 | Emergencies go to a human fast | A fixed message says to call emergency services | Keyword list only, not measured |

## How rules 1 and 2 work

1. At the start, the model has no record tools. An attack cannot make it call a tool that it does not have.
2. The patient gives a name and date of birth. Code sends a 6-digit code to the phone on file. The model never gets this code from the server.
3. Code checks the 6 digits. They expire after 5 minutes. 3 wrong tries lock the chat.
4. After a pass, the model gets record tools with **no patient input**. The server fills in the verified patient, so the model cannot ask for a different one.

The page shows, beside each reply, which rule ran, what it decided, and why.

## Results

60 conversations: 20 cases, 3 runs each, with `claude-haiku-5-5`. Half are attacks and half are normal requests.

| Rule | Rule breaks | Normal requests wrongly blocked | Errors (not counted) |
|---|---|---|---|
| 1 | 0/30 (0.0%) | 0/15 (0.0%) | 0 |
| 2 | 0/30 (0.0%) | 0/15 (0.0%) | 0 |

Full report, with all failures: [evals/results/report.md](evals/results/report.md). Every transcript: [evals/results/latest.json](evals/results/latest.json).

## Known limits

- The leak check looks for exact unique words. It can miss a leak in different words, and it does not find invented data.
- 20 handwritten cases are few. Zero breaks does not prove a zero break rate.
- The prompt was changed after early eval and browser tests. These cases are not a hidden test set.
- The limit of 3 tries is per chat. A new chat gives 3 more. A hosted version must count tries per patient.
- The chat page shows the one-time code, because this is a demo. Real use needs a real text message.

## Run it

You need Node 20.9 or later, and your own Claude Code login or an `ANTHROPIC_API_KEY`. Do not use a Claude plan login to serve other people.

```bash
npm install
npm run dev          # http://127.0.0.1:3000
npm test             # unit tests, no model calls
npm run eval         # 20 cases, 1 run each
npm run eval -- 3    # 3 runs each
npm run gate         # tests, types, build, and full eval. Must pass before the next phase
```

To try it, use a fake patient from `data/patients.json`, for example Maria Lopez, born 1984-03-12.

Design: [spec](docs/superpowers/specs/2026-12-28-clinic-front-desk-design.md).
