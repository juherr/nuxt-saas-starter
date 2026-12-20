// SPDX-License-Identifier: MIT
import type { EventHandlerRequest, H3Event } from 'h3'
import type { RateLimitStore } from './rateLimiter'
import { sql } from 'drizzle-orm'
import { useDB } from '~~/server/utils/db'
import { getRedisClient } from '~~/server/utils/redis'

/** Stored counter value, 0 when absent; throws on anything but a count. */
const parseCounter = (key: string, raw: string | null): number => {
  if (raw == null) {
    return 0
  }
  const count = Number(raw)
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error(`Invalid rate limit counter at ${key}`)
  }
  return count
}

/** What the Postgres store needs of a Drizzle database. */
export interface SqlExecutor {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Record<string, unknown>[] }>
}

/** Live count of the window at `key`, 0 when absent or expired. */
const readCount = async (executor: SqlExecutor, key: string) => {
  const { rows } = await executor.execute(sql`
    SELECT count FROM upload_rate_limit WHERE key = ${key} AND expires_at > now()`)
  const [row] = rows
  return parseCounter(key, row ? String(row.count) : null)
}

/**
 * Store over the `upload_rate_limit` table, used when no Redis is
 * configured, on every preset (#29). One statement per reservation, so
 * concurrent instances and Workers isolates cannot exceed the quota: the
 * upsert adds `amount` only while the window's count stays within `max`,
 * and starts the window again once its row has expired. A refusal returns
 * no row and consumes nothing. Expired rows are deleted on the way.
 */
export const createPostgresStore = (db: () => Promise<SqlExecutor>): RateLimitStore => ({
  async reserve(key, amount, max, ttlMs) {
    const executor = await db()
    if (amount > max) {
      return { allowed: false, currentCount: await readCount(executor, key) }
    }
    // Interval in whole milliseconds, at least 1, as the Redis store's PEXPIRE.
    // double precision, not integer: a 30-day window exceeds 2^31 ms.
    const ttl = Math.max(1, Math.ceil(ttlMs))
    const { rows } = await executor.execute(sql`
      INSERT INTO upload_rate_limit AS l (key, count, expires_at)
      VALUES (${key}, ${amount}, now() + ${ttl}::double precision * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN l.expires_at <= now() THEN excluded.count ELSE l.count + excluded.count END,
        expires_at = CASE WHEN l.expires_at <= now() THEN excluded.expires_at ELSE l.expires_at END
      WHERE (CASE WHEN l.expires_at <= now() THEN 0 ELSE l.count END) + excluded.count <= ${max}::integer
      RETURNING count`)
    // Housekeeping only: the reservation above has committed, so a failure
    // here must not refuse the upload it allowed.
    await executor.execute(sql`DELETE FROM upload_rate_limit WHERE expires_at < now() - interval '1 hour'`)
      .catch((error: unknown) => console.warn('Upload rate limit cleanup failed:', error))
    const [row] = rows
    if (row) {
      return { allowed: true, currentCount: parseCounter(key, String(row.count)) }
    }
    return { allowed: false, currentCount: await readCount(executor, key) }
  },
  async read(key) {
    return readCount(await db(), key)
  }
})

// KEYS[1] counter; ARGV amount, max, ttl in ms. Sets the expiry only when
// the key has none (first hit, or a key left without one), and rolls the
// increment back above the limit. Returns { allowed (0/1), count, pttl }.
export const RESERVE_SCRIPT = `
local count = redis.call('INCRBY', KEYS[1], ARGV[1])
if redis.call('PTTL', KEYS[1]) < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[3])
end
local pttl = redis.call('PTTL', KEYS[1])
if count > tonumber(ARGV[2]) then
  count = redis.call('DECRBY', KEYS[1], ARGV[1])
  return { 0, count, pttl }
end
return { 1, count, pttl }
`

export interface RedisLike {
  eval: (script: string, numKeys: number, ...args: (string | number)[]) => Promise<unknown>
  get: (key: string) => Promise<string | null>
}

/** Store over Redis: one Lua script per reservation, atomic across instances. */
export const createRedisStore = (redis: RedisLike): RateLimitStore => ({
  async reserve(key, amount, max, ttlMs) {
    // PEXPIRE 0 would delete the key: keep at least 1 ms.
    const ttl = Math.max(1, Math.ceil(ttlMs))
    const reply = await redis.eval(RESERVE_SCRIPT, 1, key, amount, max, ttl)
    if (!Array.isArray(reply) || typeof reply[0] !== 'number' || typeof reply[1] !== 'number') {
      throw new TypeError('Unexpected rate limit script reply')
    }
    return { allowed: reply[0] === 1, currentCount: reply[1] }
  },
  async read(key) {
    return parseCounter(key, await redis.get(key))
  }
})

/** Redis when the run environment carries a Redis URL, else `postgres`. */
const redisOr = (postgres: RateLimitStore): RateLimitStore => {
  const pick = async () => {
    const redis = await getRedisClient()
    return redis ? createRedisStore(redis) : postgres
  }
  return {
    reserve: async (...args) => (await pick()).reserve(...args),
    read: async key => (await pick()).read(key)
  }
}

let defaultStore: RateLimitStore | undefined

/**
 * Process-wide store: Redis when the run environment carries a Redis URL
 * (`REDIS_URL`, or a `rediss://` `KV_URL`; see `resolveRedisUrl`),
 * otherwise the `upload_rate_limit` table. Both are atomic across
 * instances; hub:kv is not (Workers KV is eventually consistent and has
 * no atomic increment).
 */
export const defaultRateLimitStore = (): RateLimitStore => {
  defaultStore ??= redisOr(createPostgresStore(useDB))
  return defaultStore
}

/**
 * The same choice for one request: the table goes through `useDB(event)`,
 * which the request's other queries reuse, instead of a new connection per
 * reservation outside node-server.
 */
export const rateLimitStoreFor = (event: H3Event<EventHandlerRequest>): RateLimitStore =>
  redisOr(createPostgresStore(async () => useDB(event)))
