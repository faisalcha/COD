import IORedis from "ioredis";
import { CachePort } from "@/application/ports/CachePort";

const INVALIDATE_TAG = `
local m = redis.call('SMEMBERS', KEYS[1])
if #m > 0 then redis.call('UNLINK', unpack(m)) end
redis.call('UNLINK', KEYS[1])
return #m`;

export class RedisCacheAdapter implements CachePort {
  constructor(private redis: IORedis, private prefix = "cache:") {}
  async invalidateTag(tag: string) {
    await this.redis.eval(INVALIDATE_TAG, 1, `${this.prefix}tag:${tag}`).catch(() => {});
  }
}
