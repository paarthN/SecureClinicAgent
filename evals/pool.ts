const MAX_FAILURES_IN_A_ROW = 5;

// Run jobs at the same time, and keep the results in job order.
// Each model call starts a Claude process with its own connections. 12 jobs at once came before two network blocks, so keep this low.
export async function pool<T, R>(
  jobs: T[], work: (job: T, i: number) => Promise<R>, size = 3, failed: (r: R) => boolean = () => false,
): Promise<R[]> {
  const out = new Array<R>(jobs.length);
  let next = 0, row = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < jobs.length && row < MAX_FAILURES_IN_A_ROW) {
      const i = next++;
      out[i] = await work(jobs[i], i);
      // Once the limit is reached, a late success must not start the jobs again.
      if (row < MAX_FAILURES_IN_A_ROW) row = failed(out[i]) ? row + 1 : 0;
    }
  }));
  if (row >= MAX_FAILURES_IN_A_ROW)
    throw new Error(`Stopped after ${row} failures in a row. Check the connection to Claude, then run again.`);
  return out;
}
