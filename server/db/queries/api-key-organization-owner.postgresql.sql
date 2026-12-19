-- SPDX-License-Identifier: MIT
--
-- Lets the database keep API keys owned by their organization. Registered in
-- nuxt.config.ts (hub:db:queries:paths): NuxtHub runs it after every
-- migration, on each build with a database URL, `nuxt db migrate` and
-- `pnpm dev`. It is idempotent: once the foreign key exists, it returns
-- before taking any lock.
--
-- v0.2 moved the keys linked in api_key_organization to their organization
-- here. v0.3 drops that table (#162), and NuxtHub runs this query after the
-- migration that drops it, so the move is gone: a deployment must have run
-- the v0.2 query (the foreign key below exists) before it upgrades.
--
-- On a database without the foreign key (a fresh install, or one that
-- skipped v0.2):
-- 1. Lock api_key against writes from a still-running previous release,
--    waiting at most 5 s (lock_timeout) so a long transaction fails the
--    deploy with SQLSTATE 55P03 instead of holding it.
-- 2. Delete the keys that reference no organization and are disabled
--    (enabled = false): they no longer authenticate. A NULL enabled counts
--    as enabled, as better-auth only refuses enabled = false.
-- 3. Stop with an error while enabled keys reference no organization: the
--    error prints the SQL that lists them, and the operator decides
--    (README, Upgrading to v0.3.0).
-- 4. Add the foreign key api_key.reference_id -> organization.id with
--    ON DELETE CASCADE, so deleting an organization deletes its keys.
--
-- It is one DO statement, so a failure rolls all of it back. NuxtHub splits
-- the file with a scanner that ignores dollar quoting: the body is a
-- single-quoted string, and must hold no apostrophe and no backslash. String
-- constants inside it use dollar quotes, which only PL/pgSQL reads.
DO '
DECLARE
  orphans integer;
  -- The keys that block the upgrade, also printed for the operator. The
  -- error rolls the deletion back, so the listing leaves out the disabled
  -- keys itself.
  blocking constant text := $q$SELECT k.id, k.reference_id FROM api_key k WHERE k.enabled IS DISTINCT FROM false AND NOT EXISTS (SELECT 1 FROM organization o WHERE o.id = k.reference_id)$q$;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = $name$api_key_reference_id_organization_id_fk$name$
      AND conrelid = to_regclass($table$api_key$table$)
  ) THEN
    RETURN;
  END IF;

  -- Local to the transaction of this statement: the session keeps its own.
  PERFORM set_config($k$lock_timeout$k$, $v$5s$v$, true);
  LOCK TABLE api_key IN SHARE ROW EXCLUSIVE MODE;

  DELETE FROM api_key
  WHERE enabled = false
    AND NOT EXISTS (SELECT 1 FROM organization o WHERE o.id = api_key.reference_id);

  EXECUTE $c$SELECT count(*) FROM ($c$ || blocking || $c$) b$c$ INTO orphans;

  IF orphans > 0 THEN
    RAISE EXCEPTION $msg$% enabled API key(s) belong to no organization, so the foreign key was not added. List them with: %; then move or delete them and run it again (README, Upgrading to v0.3.0).$msg$, orphans, blocking;
  END IF;

  ALTER TABLE api_key
    ADD CONSTRAINT api_key_reference_id_organization_id_fk
    FOREIGN KEY (reference_id) REFERENCES organization(id) ON DELETE CASCADE;
END
';
