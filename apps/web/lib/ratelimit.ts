/**
 * In-process sliding-window rate limiter. Good enough for single-node demo
 * installs. For prod, swap the Map for Redis INCR + TTL.
 */

type Bucket = { reset: number; count: number };
const buckets = new Map<string, Bucket>();

export function rateLimitCheck(key: string, limit: number, windowMs: number): { ok: boolean; remaining: number; resetMs: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    const reset = now + windowMs;
    buckets.set(key, { reset, count: 1 });
    return { ok: true, remaining: limit - 1, resetMs: windowMs };
  }
  if (b.count >= limit) {
    return { ok: false, remaining: 0, resetMs: b.reset - now };
  }
  b.count += 1;
  return { ok: true, remaining: limit - b.count, resetMs: b.reset - now };
}
