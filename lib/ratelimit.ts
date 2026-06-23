import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

interface LimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
  /**
   * Set when durable rate limiting is required (production) but Upstash is not
   * configured. Callers should fail safe (e.g. 503) instead of serving traffic
   * behind the weak in-memory limiter.
   */
  configError?: boolean;
}

interface MemoryBucket {
  count: number;
  reset: number;
}

const DEFAULT_RATE_LIMIT_MAX = 20;
const DEFAULT_RATE_LIMIT_WINDOW = "60 s";

const memoryBuckets = new Map<string, MemoryBucket>();
let cachedRedis: Redis | null | undefined;
let cachedLimiter: Ratelimit | null | undefined;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function parseWindowMs(value: string | undefined): number {
  const source = value || DEFAULT_RATE_LIMIT_WINDOW;
  const match = source.trim().match(/^(\d+)\s*([smhd])$/i);
  if (!match) return 60_000;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * multipliers[unit];
}

export function hasUpstashConfig(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function redisClient(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  cachedRedis = url && token ? new Redis({ url, token }) : null;
  return cachedRedis;
}

function upstashLimiter(): Ratelimit | null {
  if (cachedLimiter !== undefined) return cachedLimiter;

  const redis = redisClient();
  if (!redis) {
    cachedLimiter = null;
    return cachedLimiter;
  }

  const limit = parsePositiveInt(process.env.RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT_MAX);
  const window = process.env.RATE_LIMIT_WINDOW || DEFAULT_RATE_LIMIT_WINDOW;
  cachedLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, window as never),
    analytics: false,
  });
  return cachedLimiter;
}

function memoryLimit(identifier: string): LimitResult {
  const now = Date.now();
  const limit = parsePositiveInt(process.env.RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT_MAX);
  const windowMs = parseWindowMs(process.env.RATE_LIMIT_WINDOW);
  const current = memoryBuckets.get(identifier);

  if (!current || current.reset <= now) {
    const reset = now + windowMs;
    memoryBuckets.set(identifier, { count: 1, reset });
    return { success: true, limit, remaining: limit - 1, reset };
  }

  current.count += 1;
  return {
    success: current.count <= limit,
    limit,
    remaining: Math.max(0, limit - current.count),
    reset: current.reset,
  };
}

export async function checkRateLimit(identifier: string): Promise<LimitResult> {
  const limiter = upstashLimiter();

  if (!limiter) {
    // In production we refuse to silently rely on the per-process in-memory
    // limiter, which does not protect a multi-instance serverless deployment.
    if (isProduction()) {
      return { success: false, limit: 0, remaining: 0, reset: Date.now(), configError: true };
    }
    return memoryLimit(identifier);
  }

  const result = await limiter.limit(identifier);
  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    reset: result.reset,
  };
}

export function clientIdentifier(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwardedFor || headers.get("x-real-ip") || "local-demo";
}

export async function consumeLlmBudget(): Promise<boolean> {
  const budget = parsePositiveInt(process.env.LLM_DAILY_BUDGET, 0);
  if (!budget) return true;

  const day = new Date().toISOString().slice(0, 10);
  const redis = redisClient();
  if (redis) {
    const key = `llm-budget:${day}`;
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, 86_400);
    }
    return count <= budget;
  }

  const key = `llm-budget:${day}`;
  const current = memoryBuckets.get(key);
  const reset = Date.now() + 86_400_000;
  if (!current || current.reset <= Date.now()) {
    memoryBuckets.set(key, { count: 1, reset });
    return true;
  }
  current.count += 1;
  return current.count <= budget;
}
