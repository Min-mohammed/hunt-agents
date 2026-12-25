/** Runs a list with a few at a time, so no service has to slow us down. */
export async function pool<T>(items: T[], n: number, f: (x: T) => Promise<unknown>, stop?: () => boolean) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length && !stop?.()) await f(q.shift()!); }));
}
