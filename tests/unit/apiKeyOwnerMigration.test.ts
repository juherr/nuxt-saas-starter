// SPDX-License-Identifier: MIT
import type { TestDatabase } from './support/postgres'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { apiKeyOwnerQueryPath, readSqlFile } from './support/nuxthubSql'
import { applySqlLikeNuxtHub, appSchemaStatements, createTestDatabase, describeWithPostgres } from './support/postgres'

// The API key owner query against a real Postgres: a fresh install, a
// database upgraded through v0.2, and one that skipped it.
const FK_NAME = 'api_key_reference_id_organization_id_fk'

describeWithPostgres('the API key owner upgrade query', () => {
  let database: TestDatabase
  let client: pg.Client
  let schemaStatements: string[]

  beforeAll(async () => {
    database = await createTestDatabase()
    client = database.client
    schemaStatements = await appSchemaStatements()
  })

  beforeEach(async () => {
    await database.reset()
  })

  afterAll(async () => {
    await database?.drop()
  })

  const runUpgrade = () => applySqlLikeNuxtHub(client, readSqlFile(apiKeyOwnerQueryPath))

  const createCurrentSchema = async () => {
    for (const statement of schemaStatements) {
      await client.query(statement)
    }
  }

  const insertUser = (id: string) => client.query(
    'INSERT INTO "user" (id, name, email) VALUES ($1, $1, $1 || \'@example.test\')',
    [id]
  )

  const insertOrganization = (id: string) => client.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $1, $1, now())',
    [id]
  )

  // Columns shared by the 1.4 "apiKey" (user_id) and the 1.7 api_key.
  const insertKey = (table: '"apiKey"' | 'api_key', owner: 'user_id' | 'reference_id', id: string, ownerId: string, enabled: boolean | null = true) =>
    client.query(
      `INSERT INTO ${table} (id, ${owner}, key, start, prefix, enabled, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now(), now())`,
      [id, ownerId, `hashed-${id}`, `sk_${id}`, 'sk_', enabled]
    )

  const keys = async () => (await client.query(
    'SELECT id, reference_id, key, start, prefix, enabled FROM api_key ORDER BY id'
  )).rows

  const ownerForeignKey = async () => (await client.query(
    `SELECT confdeltype FROM pg_constraint
     WHERE conname = $1 AND conrelid = to_regclass('api_key')`,
    [FK_NAME]
  )).rows

  const upgradeError = async () => {
    const error = await runUpgrade().then(() => null, (e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    return error as Error
  }

  // A deployment that ran the v0.2 query: its keys belong to their
  // organization and the foreign key exists. The migration generated for
  // v0.3 drops the link table first, then NuxtHub runs the query.
  describe('on a database upgraded through v0.2', () => {
    beforeEach(async () => {
      await createCurrentSchema()
      await insertUser('user-1')
      await insertOrganization('org-1')
      await client.query(`CREATE TABLE api_key_organization (
        api_key_id text PRIMARY KEY REFERENCES api_key(id) ON DELETE CASCADE,
        organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE
      )`)
      await insertKey('api_key', 'reference_id', 'key-1', 'org-1')
      await client.query('INSERT INTO api_key_organization (api_key_id, organization_id) VALUES ($1, $2)', ['key-1', 'org-1'])
      await runUpgrade()
      await client.query('DROP TABLE api_key_organization')
    })

    it('no longer declares the link table, so db:generate drops it', () => {
      expect(schemaStatements.join('\n')).not.toContain('api_key_organization')
    })

    it('keeps the keys and the foreign key once the link table is dropped', async () => {
      await runUpgrade()

      expect(await keys()).toEqual([
        { id: 'key-1', reference_id: 'org-1', key: 'hashed-key-1', start: 'sk_key-1', prefix: 'sk_', enabled: true }
      ])
      expect(await ownerForeignKey()).toEqual([{ confdeltype: 'c' }])
    })

    it('lets the foreign key delete the keys of a deleted organization', async () => {
      await client.query('DELETE FROM organization WHERE id = $1', ['org-1'])

      expect(await keys()).toEqual([])
    })

    it('refuses a key that references a missing organization', async () => {
      await expect(insertKey('api_key', 'reference_id', 'key-2', 'org-missing'))
        .rejects
        .toMatchObject({ code: '23503', constraint: FK_NAME })
    })
  })

  // A deployment that skipped v0.2: the migration has dropped the link
  // table, and its keys still reference their creator. The query cannot
  // recover the links any more: it refuses instead of adding the foreign key.
  describe('on a database that skipped v0.2', () => {
    beforeEach(async () => {
      await createCurrentSchema()
      await insertUser('user-1')
      await insertOrganization('org-1')
    })

    it('deletes the disabled keys that belong to no organization', async () => {
      await insertKey('api_key', 'reference_id', 'key-owned', 'org-1')
      await insertKey('api_key', 'reference_id', 'key-disabled', 'user-1', false)

      await runUpgrade()

      expect((await keys()).map(key => key.id)).toEqual(['key-owned'])
      expect(await ownerForeignKey()).toEqual([{ confdeltype: 'c' }])
    })

    it('stops on enabled keys that belong to no organization and changes nothing', async () => {
      await insertKey('api_key', 'reference_id', 'key-owned', 'org-1')
      await insertKey('api_key', 'reference_id', 'key-disabled', 'user-1', false)
      await insertKey('api_key', 'reference_id', 'key-enabled', 'user-1')
      await insertKey('api_key', 'reference_id', 'key-null', 'user-1', null)
      const before = await keys()

      const error = await upgradeError()

      expect(error.message).toContain('2 enabled API key(s) belong to no organization')
      expect(error.message).toContain('Upgrading to v0.3.0')
      expect(await keys()).toEqual(before)
      expect(await ownerForeignKey()).toEqual([])
    })

    // The error rolls the deletion back too: the listing printed for the
    // operator must still leave out the disabled keys.
    it('prints a listing of exactly the keys that block it, and completes once they are gone', async () => {
      await insertKey('api_key', 'reference_id', 'key-owned', 'org-1')
      await insertKey('api_key', 'reference_id', 'key-disabled', 'user-1', false)
      await insertKey('api_key', 'reference_id', 'key-enabled', 'user-1')
      await insertKey('api_key', 'reference_id', 'key-null', 'user-1', null)

      const error = await upgradeError()
      const listing = /List them with: (.+?); then/.exec(error.message)?.[1]
      expect(listing).toBeTruthy()
      const listed = (await client.query(listing ?? '')).rows

      expect(listed.map(row => row.id).sort()).toEqual(['key-enabled', 'key-null'])

      await client.query('DELETE FROM api_key WHERE id = ANY($1)', [listed.map(row => row.id)])
      await runUpgrade()

      expect((await keys()).map(key => key.id)).toEqual(['key-owned'])
      expect(await ownerForeignKey()).toEqual([{ confdeltype: 'c' }])
    })

    it('completes once the operator has moved the remaining keys', async () => {
      await insertKey('api_key', 'reference_id', 'key-enabled', 'user-1')
      await upgradeError()

      await client.query('UPDATE api_key SET reference_id = $1 WHERE id = $2', ['org-1', 'key-enabled'])
      await runUpgrade()

      expect(await keys()).toMatchObject([{ id: 'key-enabled', reference_id: 'org-1' }])
      expect(await ownerForeignKey()).toHaveLength(1)
    })
  })

  describe('while another connection holds a lock on api_key', () => {
    // A long transaction of a running instance, or an operator session.
    const withLockHeld = async (run: () => Promise<void>) => {
      const other = new pg.Client({ connectionString: database.url })
      await other.connect()
      try {
        await other.query('BEGIN')
        await other.query('LOCK TABLE api_key IN ACCESS EXCLUSIVE MODE')
        await run()
      }
      finally {
        await other.query('ROLLBACK').catch(() => {})
        await other.end()
      }
    }

    const lockTimeout = async () => (await client.query('SHOW lock_timeout')).rows[0]?.lock_timeout

    beforeEach(async () => {
      await createCurrentSchema()
    })

    it('does not wait for the lock once the foreign key exists', async () => {
      await runUpgrade()

      await withLockHeld(async () => {
        const settled = await Promise.race([
          runUpgrade().then(() => 'completed'),
          new Promise(resolve => setTimeout(resolve, 1000, 'waiting'))
        ])

        expect(settled).toBe('completed')
      })
    })

    it('gives up on the lock after its lock_timeout instead of waiting', { timeout: 20_000 }, async () => {
      await withLockHeld(async () => {
        const settled = await Promise.race([
          runUpgrade().then(() => 'completed', (error: unknown) => error),
          new Promise(resolve => setTimeout(resolve, 9000, 'still waiting'))
        ])

        expect(settled).toMatchObject({ code: '55P03' })
      })
      expect(await ownerForeignKey()).toEqual([])
      expect(await lockTimeout()).toBe('0')
    })

    it('leaves the lock_timeout of the session unchanged', async () => {
      await runUpgrade()

      expect(await ownerForeignKey()).toHaveLength(1)
      expect(await lockTimeout()).toBe('0')
    })
  })

  it('applies to a fresh install', async () => {
    await createCurrentSchema()

    await runUpgrade()

    expect(await ownerForeignKey()).toEqual([{ confdeltype: 'c' }])
  })
})
