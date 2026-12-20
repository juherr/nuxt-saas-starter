// SPDX-License-Identifier: MIT
import { index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

// Upload rate limit counters when no Redis is configured
// (server/services/file/rateLimitStores.ts, createPostgresStore): one row
// per user and fixed window, updated by a single atomic statement so that
// concurrent instances or Workers isolates cannot exceed the quota (#29).
export const uploadRateLimit = pgTable(
  'upload_rate_limit',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
  },
  table => [
    index('upload_rate_limit_expires_at_idx').on(table.expiresAt)
  ]
)
