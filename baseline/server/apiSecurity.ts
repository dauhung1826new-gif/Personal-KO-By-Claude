import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';

export interface CorsEvaluationResult {
  hasOriginHeader: boolean;
  allowed: boolean;
  matchedOrigin: string | null;
}

export interface RateLimitConfig {
  windowMs: number;
  aiMaxRequests: number;
  fetchMaxRequests: number;
  maxEntries: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAtMs: number;
}

export type RateLimitBucket = 'ai' | 'fetch';

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1, max = 1_000_000): number {
  if (!raw) return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) return fallback;
  return num;
}

export function normalizeIpAddress(rawIp: string | undefined): string {
  if (!rawIp || typeof rawIp !== 'string') return 'unknown';
  let trimmed = rawIp.trim();
  if (!trimmed) return 'unknown';

  // Strip IPv6 brackets if present
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    trimmed = trimmed.slice(1, -1);
  }
  // Strip IPv4-mapped IPv6 prefix ::ffff:127.0.0.1 -> 127.0.0.1
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    const candidate = trimmed.slice(7);
    if (net.isIPv4(candidate)) {
      return candidate;
    }
  }
  return trimmed;
}

/**
 * Parses comma-separated origin allowlist strictly via URL().
 * Rejects wildcards ('*'), 'null', non-http/https schemes, and malformed values.
 * In production, missing ALLOWED_ORIGINS fails closed (no '*' and no localhost auto-allow).
 */
export function buildAllowedOriginsSet(options?: {
  allowedOriginsEnv?: string;
  nodeEnv?: string;
  appUrl?: string;
}): Set<string> {
  const allowedOriginsEnv = options?.allowedOriginsEnv ?? process.env.ALLOWED_ORIGINS ?? '';
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const appUrl = options?.appUrl ?? process.env.APP_URL ?? '';

  const allowed = new Set<string>();

  const addCandidateOrigin = (rawCandidate: string) => {
    const trimmed = rawCandidate.trim();
    if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'null') return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      if (parsed.origin && parsed.origin !== 'null') {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries safely
    }
  };

  if (allowedOriginsEnv.trim()) {
    for (const part of allowedOriginsEnv.split(',')) {
      addCandidateOrigin(part);
    }
  }

  // Only auto-allow local dev origins when NOT running in production
  if (nodeEnv !== 'production') {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
    if (appUrl.trim()) {
      addCandidateOrigin(appUrl);
    }
  }

  return allowed;
}

/**
 * Evaluates an incoming Origin header strictly against parsed exact origins.
 * Rejects 'null', URLs with path/credentials, subdomain spoofs, and wildcards.
 */
export function evaluateCorsOrigin(
  rawOriginHeader: string | string[] | undefined,
  allowedOrigins: Set<string>
): CorsEvaluationResult {
  if (rawOriginHeader === undefined) {
    return { hasOriginHeader: false, allowed: true, matchedOrigin: null };
  }

  const raw = Array.isArray(rawOriginHeader) ? rawOriginHeader[0] : rawOriginHeader;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || trimmed.toLowerCase() === 'null') {
    return { hasOriginHeader: true, allowed: false, matchedOrigin: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { hasOriginHeader: true, allowed: false, matchedOrigin: null };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { hasOriginHeader: true, allowed: false, matchedOrigin: null };
  }

  // Exact origin representation check: rejects trailing paths, credentials, query, fragment
  if (
    parsed.origin !== trimmed ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    return { hasOriginHeader: true, allowed: false, matchedOrigin: null };
  }

  if (!allowedOrigins.has(parsed.origin)) {
    return { hasOriginHeader: true, allowed: false, matchedOrigin: null };
  }

  return {
    hasOriginHeader: true,
    allowed: true,
    matchedOrigin: parsed.origin,
  };
}

/**
 * Applies strict CORS headers to API responses without ever emitting '*' wildcard
 * or reflecting untrusted origins. Returns false if preflight OPTIONS was rejected (403),
 * or true with handled=true if OPTIONS preflight completed (204).
 */
export function handleApiCors(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: Set<string>
): { handled: boolean } {
  // Ensure any upstream middleware CORS headers are stripped before applying strict policy
  res.removeHeader('Access-Control-Allow-Origin');
  res.removeHeader('Access-Control-Allow-Methods');
  res.removeHeader('Access-Control-Allow-Headers');
  res.removeHeader('Access-Control-Allow-Credentials');

  res.setHeader('Vary', 'Origin');

  const evaluation = evaluateCorsOrigin(req.headers.origin, allowedOrigins);

  if (evaluation.hasOriginHeader && evaluation.allowed && evaluation.matchedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', evaluation.matchedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') {
    if (evaluation.hasOriginHeader && !evaluation.allowed) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          errorCode: 'CORS_FORBIDDEN',
          isTransient: false,
          error: 'Origin không được phép truy cập API.',
        })
      );
      return { handled: true };
    }

    res.statusCode = 204;
    res.end();
    return { handled: true };
  }

  return { handled: false };
}

export function buildTrustedProxiesSet(rawEnv = process.env.TRUSTED_PROXIES ?? ''): Set<string> {
  const proxies = new Set<string>();
  for (const part of rawEnv.split(',')) {
    const normalized = normalizeIpAddress(part);
    if (normalized !== 'unknown' && net.isIP(normalized) !== 0) {
      proxies.add(normalized);
    }
  }
  return proxies;
}

/**
 * Extracts client IP safely:
 * - Only trusts X-Forwarded-For when socket remoteAddress is in TRUSTED_PROXIES.
 * - Walks X-Forwarded-For from right to left to find the first non-trusted IP,
 *   preventing client-supplied left-most XFF spoofing.
 */
export function extractClientIp(
  req: IncomingMessage,
  trustedProxies: Set<string>
): string {
  const socketIp = normalizeIpAddress(req.socket?.remoteAddress);
  if (trustedProxies.size === 0 || !trustedProxies.has(socketIp)) {
    return socketIp;
  }

  const rawXff = req.headers['x-forwarded-for'];
  const xffHeader = Array.isArray(rawXff) ? rawXff.join(',') : rawXff;
  if (!xffHeader || typeof xffHeader !== 'string') {
    return socketIp;
  }

  const chain = xffHeader
    .split(',')
    .map((entry) => normalizeIpAddress(entry))
    .filter((ip) => ip !== 'unknown' && net.isIP(ip) !== 0);

  if (chain.length === 0) {
    return socketIp;
  }

  for (let i = chain.length - 1; i >= 0; i--) {
    if (!trustedProxies.has(chain[i])) {
      return chain[i];
    }
  }

  return chain[0];
}

export function getRateLimitConfigFromEnv(): RateLimitConfig {
  return {
    windowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000, 100, 3_600_000),
    aiMaxRequests: parsePositiveInt(process.env.RATE_LIMIT_AI_MAX, 20, 1, 100_000),
    fetchMaxRequests: parsePositiveInt(process.env.RATE_LIMIT_FETCH_MAX, 30, 1, 100_000),
    maxEntries: parsePositiveInt(process.env.RATE_LIMIT_MAX_ENTRIES, 10_000, 50, 500_000),
  };
}

interface BucketEntry {
  timestamps: number[];
  lastSeenAt: number;
}

/**
 * Bounded per-process sliding-window rate limiter.
 * Note: For multi-instance horizontal scaling, replace with a shared store (e.g. Redis).
 */
export class InMemoryRateLimiter {
  private readonly store = new Map<string, BucketEntry>();
  private readonly config: RateLimitConfig;
  private lastCleanupAt = 0;

  constructor(config?: Partial<RateLimitConfig>) {
    const defaults = getRateLimitConfigFromEnv();
    this.config = {
      windowMs: config?.windowMs ?? defaults.windowMs,
      aiMaxRequests: config?.aiMaxRequests ?? defaults.aiMaxRequests,
      fetchMaxRequests: config?.fetchMaxRequests ?? defaults.fetchMaxRequests,
      maxEntries: config?.maxEntries ?? defaults.maxEntries,
    };
  }

  public getLimitForBucket(bucket: RateLimitBucket): number {
    return bucket === 'ai' ? this.config.aiMaxRequests : this.config.fetchMaxRequests;
  }

  public consume(
    clientIp: string,
    bucket: RateLimitBucket,
    nowMs = Date.now()
  ): RateLimitDecision {
    const windowMs = this.config.windowMs;
    const limit = this.getLimitForBucket(bucket);
    const cutoff = nowMs - windowMs;

    if (nowMs - this.lastCleanupAt >= windowMs || this.store.size >= this.config.maxEntries) {
      this.pruneExpired(cutoff);
    }

    const key = `${bucket}:${clientIp}`;
    let entry = this.store.get(key);
    if (!entry) {
      if (this.store.size >= this.config.maxEntries) {
        this.evictOldest();
      }
      entry = { timestamps: [], lastSeenAt: nowMs };
      this.store.set(key, entry);
    }

    // Drop timestamps outside sliding window
    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);
    entry.lastSeenAt = nowMs;

    if (entry.timestamps.length >= limit) {
      const oldestInWindow = entry.timestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldestInWindow + windowMs - nowMs);
      const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);
      return {
        allowed: false,
        limit,
        remaining: 0,
        retryAfterSeconds,
        resetAtMs: oldestInWindow + windowMs,
      };
    }

    entry.timestamps.push(nowMs);
    const oldestInWindow = entry.timestamps[0] ?? nowMs;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - entry.timestamps.length),
      retryAfterSeconds: 0,
      resetAtMs: oldestInWindow + windowMs,
    };
  }

  public getTrackedKeyCount(): number {
    return this.store.size;
  }

  public clear(): void {
    this.store.clear();
  }

  private pruneExpired(cutoffMs: number): void {
    this.lastCleanupAt = Date.now();
    for (const [key, entry] of this.store.entries()) {
      entry.timestamps = entry.timestamps.filter((ts) => ts > cutoffMs);
      if (entry.timestamps.length === 0) {
        this.store.delete(key);
      }
    }
  }

  private evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, entry] of this.store.entries()) {
      if (entry.lastSeenAt < oldestTime) {
        oldestTime = entry.lastSeenAt;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      this.store.delete(oldestKey);
    }
  }
}

export function applyRateLimitHeaders(res: ServerResponse, decision: RateLimitDecision): void {
  res.setHeader('X-RateLimit-Limit', String(decision.limit));
  res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(decision.resetAtMs / 1000)));
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
  }
}
