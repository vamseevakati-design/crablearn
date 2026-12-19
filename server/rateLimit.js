const buckets = new Map();

function prune(now) {
  if (buckets.size < 500) {
    return;
  }
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function rateLimit({ key, limit, windowMs, now = Date.now() }) {
  const max = Math.max(1, Number(limit) || 1);
  const window = Math.max(1000, Number(windowMs) || 60000);
  prune(now);
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + window });
    return { allowed: true, remaining: max - 1, resetAt: now + window, retryAfterMs: 0 };
  }
  existing.count += 1;
  if (existing.count > max) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterMs: Math.max(0, existing.resetAt - now)
    };
  }
  return {
    allowed: true,
    remaining: max - existing.count,
    resetAt: existing.resetAt,
    retryAfterMs: 0
  };
}

export function consumeRateLimit(key, { limit, windowMs, now } = {}) {
  return rateLimit({ key, limit, windowMs, now });
}

export function resetRateLimits() {
  buckets.clear();
}
