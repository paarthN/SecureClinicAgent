import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";

export function sourceHash(sources: string[], extra = "") {
  const hash = createHash("sha256").update(extra);
  for (const s of sources) hash.update(readFileSync(s));
  return hash.digest("hex");
}

// Saves each finished job, so sleep or an outage does not lose a long run. The next run with the same code continues it.
// The key covers every file that can change a result, so old results never mix with new code.
export function resumable<R>(file: string, sources: string[], extra: string, bad: (r: R) => boolean) {
  const key = sourceHash(sources, extra);
  const done = new Map<number, R>();
  if (existsSync(file))
    for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      // The last line can be cut off if the process was killed.
      try { const x = JSON.parse(line); if (x.key === key) done.set(x.i, x.r); } catch { /* run it again */ }
    }
  return {
    saved: done.size,
    async run(i: number, work: () => Promise<R>): Promise<R> {
      if (done.has(i)) return done.get(i)!;
      const r = await work();
      if (!bad(r)) appendFileSync(file, JSON.stringify({ key, i, r }) + "\n");
      return r;
    },
    clear: () => rmSync(file, { force: true }),
  };
}
