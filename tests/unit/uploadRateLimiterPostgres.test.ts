// SPDX-License-Identifier: MIT
import type { SqlExecutor } from '~~/server/services/file/rateLimitStores'
import type { TestDatabase } from './support/postgres'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { RateLimitUnavailableError, UploadRateLimiter } from '~~/server/services/file/rateLimiter'
import { createPostgresStore } from '~~/server/services/file/rateLimitStores'
import { appSchemaStatements, createTestDatabase, describeWithPostgres } from './support/postgres'

// The store used without Redis, on every preset (#29), against a real
// Postgres with the app schema.
const WINDOW_MINUTES = 10
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000
// Start of a bucket, so tests can place hits at known offsets in the window.
const BUCKET_START = Math.ceil(Date.UTC(2026, 0, 1) / WINDOW_MS) * WINDOW_MS

describeWithPostgres('the upload rate limiter against Postgres', () => {
  let database: TestDatabase
  let pool: pg.Pool
  let executor: SqlExecutor

  beforeAll(async () => {
    database = await createTestDatabase()
    for (const statement of await appSchemaStatements()) {
      await database.client.query(statement)
    }
    // Several connections, so concurrent reservations really race.
    pool = new pg.Pool({ connectionString: database.url, max: 10 })
    executor = drizzle({ client: pool })
  })

  beforeEach(async () => {
    await database.client.query('DELETE FROM upload_rate_limit')
  })

  afterAll(async () => {
    await pool?.end()
    await database?.drop()
  })

  const limiter = (max: number, now = () => BUCKET_START) =>
    new UploadRateLimiter(WINDOW_MINUTES, max, createPostgresStore(async () => executor), now)

  it('accepts exactly max out of 50 concurrent requests', async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, () => limiter(5).checkAndIncrement('user-concurrent'))
    )

    expect(results.filter(r => r.allowed)).toHaveLength(5)
    expect(results.filter(r => !r.allowed).every(r => r.currentCount === 5)).toBe(true)
    expect(await limiter(5).getCurrentCount('user-concurrent')).toBe(5)
  })

  it('accepts up to max and refuses the next request with the count excluding it', async () => {
    const results = []
    for (let i = 0; i < 4; i++) {
      results.push(await limiter(3).checkAndIncrement('user-threshold'))
    }

    expect(results).toEqual([
      { allowed: true, currentCount: 1 },
      { allowed: true, currentCount: 2 },
      { allowed: true, currentCount: 3 },
      { allowed: false, currentCount: 3 }
    ])
  })

  it('reserves a batch whole or refuses it without consuming any of it', async () => {
    await limiter(5).checkAndIncrement('user-batch', 3)

    expect(await limiter(5).checkAndIncrement('user-batch', 3)).toEqual({ allowed: false, currentCount: 3 })
    expect(await limiter(5).checkAndIncrement('user-batch', 2)).toEqual({ allowed: true, currentCount: 5 })
  })

  it('refuses a batch larger than the limit without writing', async () => {
    expect(await limiter(5).checkAndIncrement('user-huge', 6)).toEqual({ allowed: false, currentCount: 0 })
    expect((await database.client.query('SELECT 1 FROM upload_rate_limit')).rowCount).toBe(0)
  })

  it('starts a new count in the next window', async () => {
    await limiter(1).checkAndIncrement('user-window')

    expect(await limiter(1, () => BUCKET_START + WINDOW_MS).checkAndIncrement('user-window'))
      .toEqual({ allowed: true, currentCount: 1 })
  })

  it('pins the expiry to the end of the bucket instead of extending it on later hits', async () => {
    const expiry = async () => (await database.client.query<{ ms: number }>(
      `SELECT (extract(epoch FROM expires_at - now()) * 1000)::int AS ms FROM upload_rate_limit`
    )).rows[0]?.ms ?? 0

    await limiter(5, () => BUCKET_START + 2 * 60 * 1000).checkAndIncrement('user-ttl')
    const first = await expiry()
    await limiter(5, () => BUCKET_START + 5 * 60 * 1000).checkAndIncrement('user-ttl')

    expect(first).toBeGreaterThan(8 * 60 * 1000 - 5000)
    expect(first).toBeLessThanOrEqual(8 * 60 * 1000)
    expect(await expiry()).toBeLessThanOrEqual(first)
  })

  it('accepts a window longer than 2^31 ms (30 days)', async () => {
    const days30 = 30 * 24 * 60
    const store = createPostgresStore(async () => executor)
    const result = await new UploadRateLimiter(days30, 5, store, () => Math.ceil(BUCKET_START / (days30 * 60_000)) * days30 * 60_000)
      .checkAndIncrement('user-30-days')

    expect(result).toEqual({ allowed: true, currentCount: 1 })
    const { rows } = await database.client.query<{ days: number }>(
      `SELECT round(extract(epoch FROM expires_at - now()) / 86400)::int AS days FROM upload_rate_limit`
    )
    expect(rows).toEqual([{ days: 30 }])
  })

  it('counts again from zero once a row has expired', async () => {
    await limiter(1).checkAndIncrement('user-expired')
    await database.client.query(`UPDATE upload_rate_limit SET expires_at = now() - interval '1 second'`)

    expect(await limiter(1).getCurrentCount('user-expired')).toBe(0)
    expect(await limiter(1).checkAndIncrement('user-expired')).toEqual({ allowed: true, currentCount: 1 })
  })

  it('deletes rows that expired more than an hour ago', async () => {
    await database.client.query(
      `INSERT INTO upload_rate_limit (key, count, expires_at) VALUES ('stale', 1, now() - interval '2 hours')`
    )

    await limiter(5).checkAndIncrement('user-cleanup')

    expect((await database.client.query(`SELECT key FROM upload_rate_limit ORDER BY key`)).rows.map(r => r.key))
      .toEqual([`upload_rate_limit:user-cleanup:${BUCKET_START / WINDOW_MS}`])
  })
})

describe('the upload rate limiter on the Postgres path', () => {
  it('fails closed with a distinct error when the database errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const executor: SqlExecutor = { execute: vi.fn().mockRejectedValue(new Error('connection refused')) }
    const limiter = new UploadRateLimiter(WINDOW_MINUTES, 5, createPostgresStore(async () => executor))

    await expect(limiter.checkAndIncrement('user-db-down')).rejects.toThrow(RateLimitUnavailableError)
    vi.restoreAllMocks()
  })

  it('keeps a reservation when only the cleanup of expired rows fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const execute = vi.fn<SqlExecutor['execute']>()
      .mockResolvedValueOnce({ rows: [{ count: 1 }] })
      .mockRejectedValueOnce(new Error('cleanup failed'))
    const limiter = new UploadRateLimiter(WINDOW_MINUTES, 5, createPostgresStore(async () => ({ execute })))

    await expect(limiter.checkAndIncrement('user-cleanup-fails')).resolves.toEqual({ allowed: true, currentCount: 1 })
    expect(warn).toHaveBeenCalledWith('Upload rate limit cleanup failed:', expect.any(Error))
    vi.restoreAllMocks()
  })

  it('propagates database errors from getCurrentCount instead of reading 0', async () => {
    const executor: SqlExecutor = { execute: vi.fn().mockRejectedValue(new Error('connection refused')) }
    const limiter = new UploadRateLimiter(WINDOW_MINUTES, 5, createPostgresStore(async () => executor))

    await expect(limiter.getCurrentCount('user-db-count')).rejects.toThrow('connection refused')
  })
})
