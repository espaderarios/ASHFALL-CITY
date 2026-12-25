import { ApiError } from "./http";
import { sha256Hex } from "./crypto";
import type { Env } from "./types";

interface RateLimitBucket {
  key: string;
  scope: "ip" | "global";
  maximum: number;
  windowMs: number;
}

export async function enforceRateLimits(
  env: Env,
  request: Request,
  buckets: RateLimitBucket[],
): Promise<void> {
  const now = Date.now();
  const ipAddress = request.headers.get("CF-Connecting-IP") ?? "local-development";
  const ipHash = await sha256Hex(ipAddress);
  const keyedBuckets = await Promise.all(
    buckets.map(async (bucket) => ({
      ...bucket,
      hash: await sha256Hex(
        `${bucket.key}:${bucket.scope === "ip" ? ipHash : "global"}`,
      ),
    })),
  );

  await env.DB.prepare(
    "DELETE FROM auth_rate_limits WHERE window_started_at < ?",
  )
    .bind(now - 86_400_000)
    .run();

  await env.DB.batch(
    keyedBuckets.map((bucket) =>
      env.DB.prepare(
        `INSERT INTO auth_rate_limits (bucket_hash, window_started_at, attempts)
         VALUES (?, ?, 1)
         ON CONFLICT(bucket_hash) DO UPDATE SET
           attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END,
           window_started_at = CASE WHEN window_started_at <= ? THEN ? ELSE window_started_at END`,
      ).bind(
        bucket.hash,
        now,
        now - bucket.windowMs,
        now - bucket.windowMs,
        now,
      ),
    ),
  );

  const counts = await Promise.all(
    keyedBuckets.map((bucket) =>
      env.DB.prepare(
        "SELECT attempts FROM auth_rate_limits WHERE bucket_hash = ?",
      )
        .bind(bucket.hash)
        .first<{ attempts: number }>(),
    ),
  );

  if (
    counts.some(
      (row, index) => (row?.attempts ?? 0) > keyedBuckets[index].maximum,
    )
  ) {
    throw new ApiError(429, "Too many attempts. Wait before trying again.");
  }
}

export function registrationRateLimit(): RateLimitBucket[] {
  return [{ key: "registration", scope: "ip", maximum: 5, windowMs: 10 * 60_000 }];
}

export async function loginRateLimit(email: string): Promise<RateLimitBucket[]> {
  const emailHash = await sha256Hex(email);
  return [
    { key: "login-ip", scope: "ip", maximum: 20, windowMs: 60_000 },
    { key: `login-account:${emailHash}`, scope: "global", maximum: 12, windowMs: 5 * 60_000 },
  ];
}
