// SPDX-License-Identifier: MIT
import type { RateLimitStore } from '~~/server/services/file/rateLimiter'
import { describe, expect, it, vi } from 'vitest'
import { RateLimitUnavailableError, UploadRateLimiter } from '~~/server/services/file/rateLimiter'
import { createRedisStore } from '~~/server/services/file/rateLimitStores'

const WINDOW_MINUTES = 10
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000
// Start of a bucket, so tests can place hits at known offsets in the window.
const BUCKET_START = Math.ceil(Date.UTC(2026, 0, 1) / WINDOW_MS) * WINDOW_MS

describe('the upload rate limiter on the Redis path', () => {
  it('fails closed with a distinct error when Redis errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const redis = {
      eval: vi.fn().mockRejectedValue(new Error('Command timed out')),
      get: vi.fn()
    }
    const limiter = new UploadRateLimiter(WINDOW_MINUTES, 5, createRedisStore(redis))

    await expect(limiter.checkAndIncrement('user-redis-down')).rejects.toThrow(RateLimitUnavailableError)
    vi.restoreAllMocks()
  })

  it('passes the time left in the bucket as the expiry in milliseconds', async () => {
    const redis = { eval: vi.fn().mockResolvedValue([1, 1, 1000]), get: vi.fn() }
    const limiter = new UploadRateLimiter(WINDOW_MINUTES, 5, createRedisStore(redis), () => BUCKET_START + 1000)

    await limiter.checkAndIncrement('user-redis-ttl', 2)

    expect(redis.eval).toHaveBeenCalledWith(expect.any(String), 1, `upload_rate_limit:user-redis-ttl:${BUCKET_START / WINDOW_MS}`, 2, 5, WINDOW_MS - 1000)
  })

  it.each(['garbage', '-1', '1.5'])('rejects a corrupt counter %s on read instead of returning it', async (raw) => {
    const redis = { eval: vi.fn(), get: vi.fn().mockResolvedValue(raw) }
    const limiter = new UploadRateLimiter(WINDOW_MINUTES, 5, createRedisStore(redis), () => BUCKET_START)

    await expect(limiter.getCurrentCount('user-redis-corrupt')).rejects.toThrow('Invalid rate limit counter')
  })
})

describe('the upload rate limiter configuration', () => {
  const store: RateLimitStore = { reserve: vi.fn(), read: vi.fn() }

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects a window of %s minutes', (minutes) => {
    expect(() => new UploadRateLimiter(minutes, 5, store)).toThrow(RangeError)
  })

  it.each([0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects a limit of %s uploads', (max) => {
    expect(() => new UploadRateLimiter(WINDOW_MINUTES, max, store)).toThrow(RangeError)
  })

  it('accepts a fractional window, which runtime config can supply', () => {
    expect(() => new UploadRateLimiter(0.5, 5, store)).not.toThrow()
  })
})
