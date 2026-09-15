# Phase 13 database adoption

**Manual operator procedure for the Node backend.** Fresh deployment and populated 0009 adoption have passed on owned disposable databases. No normal development database has been baselined by the migration work. The user controls backups, Git and the actual service cutover; complete the unchecked acceptance items before release.

## What is preserved

The historical PostgreSQL schema through `20260913_0009` is authoritative. The frozen Prisma migration `20260913000000_phase12_baseline` preserves the existing table/column names, enums, constraints, foreign-key actions, partial unique indexes, generated tsvector/GIN search, defaults and sequence definitions. `alembic_version` remains historical metadata; future application logic does not depend on it. A fresh Prisma installation creates the complete schema but does not pretend that Alembic was executed.

Existing-database adoption does not replay that SQL. It first compares the real schema with the captured Alembic reference and requires exactly the historical 0009 head. Apply acquires an adoption lock and SHARE locks on all application tables. It hashes every row in primary-key order using bounded cursors and records sequence state plus physical table/index OIDs and relfilenodes. It then runs `prisma migrate resolve --applied` and verifies the ledger checksum, schema, data, sequence and physical-object fingerprints again. Only counts and result flags are reported, never private rows or token digests. Unknown migration history or drift is rejected; compatible repeat adoption is a no-op.

PostgreSQL retains a hidden `pg_attribute` row (`attisdropped=true`) when a historical column is dropped. Its physical `attnum` is never reused, so later live columns can have gaps even though their visible schema and order are identical to a fresh baseline. The adoption comparator reads `pg_catalog`, excludes only these dropped rows, and assigns contiguous logical ordinals to the remaining live columns in physical order. Thus `1,2,3,4,<dropped 5>,6,7` compares as live order `1,2,3,4,5,6`; it does **not** ignore arbitrary ordinal differences or reorder names. Every live name, type, nullability, default, identity/generated state, collation and order remains strict, as do constraints, FK actions, indexes/partial indexes, enums, sequences and generated search definitions.

## Operator steps, after all parity gates pass

1. Stop FastAPI, Node candidates, scheduled jobs and other writers. Keep them stopped through verification. Database locks are an additional guard, not a replacement for an offline migration window.
2. Make and verify a PostgreSQL backup and a separate backup of private attachments. For example, use `pg_dump --format=custom --file=eduvault-before-phase13.dump --dbname=eduvault` with credentials supplied through the normal PostgreSQL password mechanism, not a secret-bearing command URL. Test restoration in a separate database. This project has **not** created a backup of the user's normal database.
3. Configure the Node `.env` with the same database, **same existing `SECRET_KEY`**, same absolute private storage/outbox paths, explicit institutional timezone and exact trusted origins. Only remove `+psycopg` from the PostgreSQL URL scheme. Do not change stored object keys or reset passwords/sessions. Relative paths from `backend/` and `backend-node/` point to different directories.
4. Run the following from `backend-node`, replacing the expected database name with the actual database name. The first command is read-only:

   ```text
   npm run db:adopt -- --dry-run
   npm run db:adopt -- --apply --acknowledge-backup --expect-database eduvault
   npx prisma migrate status
   ```

5. Confirm `adopted` (or `already_adopted` on a verified repeat), unchanged schema/data/physical-object flags and valid migration status. If a command reports failure, keep writers stopped and inspect before retrying. Prisma ledger resolution commits on its own connection; a later verification failure does not automatically erase its ledger entry. Do not reset the database or manually delete migration records to silence an error.
6. Run the documented Node startup and acceptance checks before directing users to it. Retain the reference application and backups until acceptance is complete. Do not run new Alembic migrations after the approved ownership transition; future schema changes belong to Prisma.

## Fresh installation

For a genuinely empty database, `npm run db:deploy` executes the full baseline. Seed with `npm run cli -- seed-catalog`, then use the hidden-password `create-admin` CLI. Fresh installation and the running Node app require no Python process.

## Verified test boundary

`backend-node/test/adoption.integration.spec.ts` creates only invocation-owned PostgreSQL databases. Its full fixture runs unchanged Alembic 0001–0009 and inserts synthetic records in all thirty application tables plus historical version metadata. It covers active/inactive/historically-unverified users, durable enrollment/instructor removals, every resource review state, immutable review/download snapshots (including unknown legacy snapshots), teaching, sessions/token digests, knowledge/generated search, video progress and answer snapshots. It verifies unchanged fingerprints and physical objects, compatible idempotent adoption, Node authentication/refresh/download/assistant operations using historical credentials, immediate login for a legacy null-verification account, and harmless retention of an obsolete verification-token row while the retired endpoint returns 404.

A dedicated regression follows the real historical sequence: migrate through 0002, add a temporary fifth `download_history` column, migrate later live columns, then drop the temporary column normally. PostgreSQL consequently retains an actual dropped `attnum=5` tombstone while `resource_file_id` starts at physical 6. Dry-run, apply and repeat adoption accept the logically identical schema and preserve rows, sequence state, table/index OIDs/relfilenodes and the tombstone itself. Negative cases still reject a missing or extra live column, material live-order swap, type/nullability/default change, removed FK and removed index. These tests never connect to or adopt the normal database.
