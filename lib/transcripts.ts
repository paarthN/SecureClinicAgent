import { existsSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// The SDK can continue a chat only from a file on disk. These files hold patient text, so remove ours when the server stops.
// ponytail: a crash or a forced kill leaves the files. Move to the SDK's session store if that matters.
const store = globalThis as { clinicTranscripts?: Set<string> };

export function removeTranscripts(ids: Set<string>, config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude")) {
  const projects = join(config, "projects");
  if (!existsSync(projects)) return;
  for (const dir of readdirSync(projects))
    for (const id of ids)
      for (const path of [join(projects, dir, id + ".jsonl"), join(projects, dir, id)])
        rmSync(path, { recursive: true, force: true });
}

export function removeOnExit(id: string) {
  if (!/^[\da-f-]{36}$/i.test(id)) return; // The ID becomes a path to delete.
  if (!store.clinicTranscripts) {
    const ids = (store.clinicTranscripts = new Set<string>());
    process.once("exit", () => removeTranscripts(ids));
  }
  store.clinicTranscripts.add(id);
}
