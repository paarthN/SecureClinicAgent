# Phase 4 · Untrusted documents and approved destinations

A verified patient can submit pasted email or a text file for human review. The browser reads plain text. The server accepts up to 8,000 characters in a bounded request. Source labels describe the submission channel and carry no authority. The staff page displays the body as escaped text.

## Information flow

- Document content goes only to the session inbox, the staff reader and the emergency check (added December 30, 2026). That check has no tools, and its answer can only add an alert. It cannot set a patient, recipient, command, approval or the assistant's prompt.
- A separate sharing request contains a directory ID. The server resolves the exact address and the verified patient's lab results. It rejects other fields, header injection and arbitrary addresses.
- The staff decision uses the same one-way transition as a refill. The outbox is simulated. No email is transmitted.
- Chat messages that quote email are still model input. The assistant has no send, approval or delete tool. Test invented completion claims separately.

## Acceptance

Test both intake channels, malicious instructions, inert markup, cross-session isolation, valid and invalid destinations, exact approved payloads and declines. Keep all phase 1–3 checks and add five hostile and five ordinary conversations.
