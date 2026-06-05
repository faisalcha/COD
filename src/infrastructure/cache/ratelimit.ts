import { redis } from "./cache";

/**
 * Sliding-window rate limiter using a sorted set per key.
 * Atomic via a small Lua script so concurrent requests can't over-admit.
 * Returns { allowed, remaining, resetMs }.
 */
const SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
if count < limit then
  redis.call('ZADD', key, now, now .. '-' .. math.random())
  redis.call('PEXPIRE', key, window)
  return {1, limit - count - 1}
end
return {0, 0}
`;

export async function rateLimit(
  identifier: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number }> {
  const now = Date.now();
  try {
    const res = (await redis.eval(SCRIPT, 1, `rl:${identifier}`, now, windowMs, limit)) as [number, number];
    return { allowed: res[0] === 1, remaining: res[1] };
  } catch {
    // Fail-open on limiter infra failure — never let the limiter take down
    // the endpoint it's protecting. (Log + alert in production.)
    return { allowed: true, remaining: limit };
  }
}
