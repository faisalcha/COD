import IORedis from "ioredis";

const redis = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

const PREFIX = "cache:";
const LOCK_TTL_MS = 3000;
const k = (key: string) => PREFIX + key;

export async function cached<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
  opts: { tags?: string[] } = {}
): Promise<T> {
  const fullKey = k(key);
  const hit = await redis.get(fullKey);
  if (hit !== null) { try { return JSON.parse(hit) as T; } catch {} }

  const lockKey = k(`lock:${key}`);
  const gotLock = await redis.set(lockKey, "1", "PX", LOCK_TTL_MS, "NX");
  if (!gotLock) {
    await new Promise((r) => setTimeout(r, 50));
    const retry = await redis.get(fullKey);
    if (retry !== null) { try { return JSON.parse(retry) as T; } catch {} }
  }

  try {
    const value = await loader();
    const payload = JSON.stringify(value);
    const pipe = redis.pipeline();
    pipe.set(fullKey, payload, "EX", ttlSeconds);
    for (const tag of opts.tags ?? []) {
      // Store the FULLY-PREFIXED key so tag invalidation can UNLINK it directly.
      pipe.sadd(k(`tag:${tag}`), fullKey);
      pipe.expire(k(`tag:${tag}`), ttlSeconds + 60);
    }
    await pipe.exec();
    return value;
  } finally {
    if (gotLock) await redis.del(lockKey);
  }
}

export async function invalidate(key: string) { await redis.del(k(key)); }

// Gather + delete the tag's members in ONE round-trip. UNLINK frees memory on
// a background thread (non-blocking), unlike DEL which blocks on large values.
const INVALIDATE_TAG = `
local members = redis.call('SMEMBERS', KEYS[1])
if #members > 0 then redis.call('UNLINK', unpack(members)) end
redis.call('UNLINK', KEYS[1])
return #members
`;
export async function invalidateTag(tag: string) {
  await redis.eval(INVALIDATE_TAG, 1, k(`tag:${tag}`)).catch(() => {});
}

export { redis };
