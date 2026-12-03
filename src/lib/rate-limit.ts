interface RateBucket {
  timestamps: number[];
  expiresAt: number;
}

const buckets = new Map<string, RateBucket>();
const MAX_BUCKETS = 10_000;

// Periodically prune expired buckets to prevent unbounded memory growth
let lastPrune = Date.now();
function pruneIfNeeded(now: number) {
  if (now - lastPrune < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastPrune = now;
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.timestamps.length === 0 || bucket.expiresAt <= now) {
      buckets.delete(key);
    }
  }
  // Hard cap fallback: evict oldest entries if map still exceeds MAX_BUCKETS
  if (buckets.size >= MAX_BUCKETS) {
    const excess = buckets.size - Math.floor(MAX_BUCKETS * 0.8);
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      if (++removed >= excess) break;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window rate limiter keyed by scope + identifier (e.g. `login:1.2.3.4`).
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  pruneIfNeeded(now);

  const windowStart = now - windowMs;
  const bucket = buckets.get(key) || { timestamps: [], expiresAt: now + windowMs };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);
  bucket.expiresAt = now + windowMs;

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    buckets.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}
