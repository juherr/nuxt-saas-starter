// SPDX-License-Identifier: MIT
import type { TestDatabase } from './support/postgres'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { appSchemaStatements, createTestDatabase, describeWithPostgres } from './support/postgres'

// The database the app's useDB would answer, here the test database.
const testDb = vi.hoisted(() => ({ current: undefined as unknown }))
const useDB = vi.hoisted(() => vi.fn(async (_event?: unknown) => testDb.current))
vi.mock('~~/server/utils/db', () => ({ useDB }))

describeWithPostgres('the upload rate limiter as the upload route builds it', () => {
  let database: TestDatabase
  let pool: pg.Pool

  beforeAll(async () => {
    database = await createTestDatabase()
    for (const statement of await appSchemaStatements()) {
      await database.client.query(statement)
    }
    pool = new pg.Pool({ connectionString: database.url, max: 10 })
    testDb.current = drizzle({ client: pool })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  afterAll(async () => {
    await pool?.end()
    await database?.drop()
  })

  it('counts in Postgres, atomically, when no Redis URL is set', async () => {
    // CI sets REDIS_URL for the whole job: force the path without Redis.
    vi.stubEnv('REDIS_URL', '')
    vi.stubEnv('KV_URL', '')
    vi.resetModules()
    const { UploadRateLimiter } = await import('~~/server/services/file/rateLimiter')

    // A new limiter per request, without a store argument, as in the route.
    const results = await Promise.all(
      Array.from({ length: 50 }, () => new UploadRateLimiter(10, 5).checkAndIncrement('user-default-store'))
    )

    expect(results.filter(r => r.allowed)).toHaveLength(5)
    const { rows } = await database.client.query('SELECT key, count FROM upload_rate_limit')
    expect(rows).toEqual([{ key: expect.stringMatching(/^upload_rate_limit:user-default-store:/), count: 5 }])
  })

  it('counts through the request\'s database with the per-request store', async () => {
    vi.stubEnv('REDIS_URL', '')
    vi.stubEnv('KV_URL', '')
    vi.resetModules()
    const { UploadRateLimiter } = await import('~~/server/services/file/rateLimiter')
    const { rateLimitStoreFor } = await import('~~/server/services/file/rateLimitStores')
    useDB.mockClear()
    const event = { context: {} } as Parameters<typeof rateLimitStoreFor>[0]

    const results = await Promise.all(
      Array.from({ length: 20 }, () => new UploadRateLimiter(10, 3, rateLimitStoreFor(event)).checkAndIncrement('user-request-store'))
    )

    expect(results.filter(r => r.allowed)).toHaveLength(3)
    expect(useDB).toHaveBeenCalledWith(event)
  })
})
