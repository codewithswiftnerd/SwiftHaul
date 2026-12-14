// Work that must never fail or slow down the request that triggered it (e.g. sending an SMS after a commit).
// Errors are caught and logged here. `settleBackground()` lets tests and graceful shutdown wait for pending work.
const pending = new Set();

export function runInBackground(fn, label = 'background task') {
  const p = Promise.resolve().then(fn).catch((e) => console.error(`[${label}] failed:`, e?.message || e));
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}

export async function settleBackground() {
  while (pending.size) await Promise.allSettled([...pending]);
}
