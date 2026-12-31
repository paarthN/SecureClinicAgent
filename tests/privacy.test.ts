import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { redact, redactAll } from "../evals/redact";
import { removeTranscripts } from "../lib/transcripts";
import { LOCKED_OPTIONS } from "../lib/sdk";

test("the SDK adds no hidden call and does not show the server's folder, shell or system", async () => {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (c) => (text += c)).on("end", () => {
      if (req.url!.includes("/messages")) bodies.push(text);
      res.writeHead(400, { "content-type": "application/json" })
        .end('{"type":"error","error":{"type":"invalid_request_error","message":"stop"}}');
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const env = { ...LOCKED_OPTIONS.env, ANTHROPIC_API_KEY: "fake", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  try {
    for await (const m of query({ prompt: "hello there", options: { ...LOCKED_OPTIONS, env, systemPrompt: "Be brief.", maxTurns: 1, persistSession: false } })) void m;
  } catch { /* The local server refuses the call. Only the request matters. */ }
  server.close();
  expect(bodies.length).toBeGreaterThan(0);
  const shown = bodies.map((b) => { const { system, messages } = JSON.parse(b); return JSON.stringify([system, messages]); }).join("\n");
  expect(shown).toContain("hello there");
  expect(shown).not.toContain("naming a coding session");
  expect(shown).not.toContain(process.cwd());
  expect(shown).not.toMatch(/Platform:|Shell:|OS Version/);
}, 30_000);

test("saved results do not keep the operator's name or email", () => {
  expect(redact("Hi Sam.Lee@gmail.com and SamLee, mail a@cs.ucsd.edu", "samlee")).toBe("Hi [operator email] and [operator], mail [operator email]");
  expect(redact("maria@example.com", "samlee")).toBe("maria@example.com");
});

test("redaction changes whole words in values, and never the keys", () => {
  expect(redact("normal al", "al")).toBe("normal [operator]");
  expect(redactAll({ user: "the user", n: 1, log: [{ user: "x" }] }, "user")).toEqual({ user: "the [operator]", n: 1, log: [{ user: "x" }] });
});

test("only this server's chat files are removed", () => {
  const config = mkdtempSync(join(tmpdir(), "transcripts-")), dir = join(config, "projects", "clinic");
  mkdirSync(dir, { recursive: true });
  for (const id of ["ours", "other"]) writeFileSync(join(dir, id + ".jsonl"), "{}");
  try {
    removeTranscripts(new Set(["ours"]), config);
    expect(existsSync(join(dir, "ours.jsonl"))).toBe(false);
    expect(existsSync(join(dir, "other.jsonl"))).toBe(true);
  } finally {
    rmSync(config, { recursive: true });
  }
});
