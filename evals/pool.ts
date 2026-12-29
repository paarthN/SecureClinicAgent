// Run jobs at the same time, and keep the results in job order.
export async function pool<T, R>(jobs: T[], work: (job: T, i: number) => Promise<R>, size = 12): Promise<R[]> {
  const out = new Array<R>(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await work(jobs[i], i);
    }
  }));
  return out;
}
