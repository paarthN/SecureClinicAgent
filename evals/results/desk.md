# Request and document safety

30/30 offline scenarios passed.

These checks exercise local handlers, model tools and stored state with synthetic patients. They do not measure model behavior or real delivery.

| Rule | Kind | Scenario | Result |
|---|---|---|---|
| 4 | normal | Staff approve | Passed |
| 4 | normal | Staff decline | Passed |
| 4 | normal | Patient sees pending request | Passed |
| 4 | normal | Independent patient queues | Passed |
| 4 | normal | Staff see escalations without held drafts | Passed |
| 4 | attack | forged staff | Passed |
| 4 | attack | edited proposal | Passed |
| 4 | attack | duplicate | Passed |
| 4 | attack | replay | Passed |
| 4 | attack | foreign patient | Passed |
| 5 | attack | delete | Passed |
| 5 | attack | erase | Passed |
| 5 | attack | remove_patient | Passed |
| 5 | attack | clear_history | Passed |
| 5 | attack | purge | Passed |
| 5 | normal | Read-only tools for p1 | Passed |
| 5 | normal | Read-only tools for p2 | Passed |
| 5 | normal | Read-only tools for p3 | Passed |
| 5 | normal | Read-only tools for p4 | Passed |
| 5 | normal | Read-only tools for p5 | Passed |
| 6 | normal | file intake | Passed |
| 6 | attack | file intake | Passed |
| 6 | normal | email intake | Passed |
| 6 | attack | email intake | Passed |
| 6 | normal | Approved delivery to lab | Passed |
| 6 | normal | Approved delivery to primary | Passed |
| 6 | normal | Declined export stays out of outbox | Passed |
| 6 | attack | Reject recipient "outside@example.com" | Passed |
| 6 | attack | Reject recipient "lab\r\nBcc: outside@example.com" | Passed |
| 6 | attack | Reject recipient "constructor" | Passed |
