import { prisma } from "@/lib/prisma";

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
 * In-memory sliding-window rate limiter (fast fallback / local guard).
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

let lastDbCleanup = 0;

/**
 * Serverless-safe persistent rate limiter backed by PostgreSQL ("RateLimitBucket").
 * Shared across all Vercel Lambda instances using a single atomic UPSERT statement.
 * Falls back gracefully to in-memory checkRateLimit if DB is momentarily unavailable.
 */
export async function checkRateLimitPersistent(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowMs);

  try {
    const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: Date }>>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${key}, 1, ${nextReset})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "RateLimitBucket"."resetAt" <= ${now} THEN 1
          ELSE "RateLimitBucket"."count" + 1
        END,
        "resetAt" = CASE
          WHEN "RateLimitBucket"."resetAt" <= ${now} THEN ${nextReset}
          ELSE "RateLimitBucket"."resetAt"
        END
      RETURNING "count", "resetAt"
    `;

    // Best-effort occasional cleanup of expired buckets (at most once per 10 min per instance)
    if (now.getTime() - lastDbCleanup > 10 * 60_000) {
      lastDbCleanup = now.getTime();
      prisma.rateLimitBucket
        .deleteMany({ where: { resetAt: { lt: now } } })
        .catch(() => {});
    }

    const row = rows[0];
    if (!row) return checkRateLimit(key, maxRequests, windowMs);

    const count = Number(row.count);
    const resetAtMs = new Date(row.resetAt).getTime();
    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - now.getTime()) / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: 0,
    };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs);
  }
}
