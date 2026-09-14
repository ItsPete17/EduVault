import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { Client } from 'pg';
import { assertSchemaEqual, schemaSnapshot, SchemaSnapshot } from './schema';

export const baselineName = '20260913000000_phase12_baseline';
export const historicalHead = '20260913_0009';
const identifier = (value: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error('Adoption refused: unsupported schema identifier');
  return '"'+value+'"';
};
export type DataFingerprint = { tables: { table: string; rows: number; sha256: string }[]; sequences: Record<string,unknown>[]; objects: Record<string,unknown>[] };

// Read each row through a bounded PostgreSQL cursor. Only hashes and counts
// leave this function: passwords, token digests, snapshots and private text are
// neither logged nor written to a report. Caller owns the transaction/snapshot.
export async function dataFingerprint(client: Client): Promise<DataFingerprint> {
  const tables = await client.query<{ name: string; keys: string[] }>(`SELECT c.relname AS name,array_agg(a.attname::text ORDER BY k.ordinality) AS keys
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_index i ON i.indrelid=c.oid AND i.indisprimary
    CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum,ordinality) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname<>'_prisma_migrations' GROUP BY c.relname ORDER BY c.relname`);
  const result: DataFingerprint = { tables: [],sequences: [],objects: [] };
  for (const table of tables.rows) {
    const digest = createHash('sha256'); let count = 0;
    await client.query(`DECLARE phase13_rows NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS payload FROM public.${identifier(table.name)} t ORDER BY ${table.keys.map(identifier).join(',')}`);
    try {
      for (;;) {
        const rows = await client.query<{ payload: string }>('FETCH FORWARD 100 FROM phase13_rows');
        if (!rows.rows.length) break;
        for (const row of rows.rows) { digest.update(String(Buffer.byteLength(row.payload))+':').update(row.payload); count++; }
      }
    } finally { await client.query('CLOSE phase13_rows'); }
    result.tables.push({ table: table.name,rows: count,sha256: digest.digest('hex') });
  }
  const sequences = await client.query<{ name: string }>("SELECT sequencename AS name FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename");
  for (const sequence of sequences.rows) result.sequences.push({ name: sequence.name,...(await client.query(`SELECT last_value::text,is_called FROM public.${identifier(sequence.name)}`)).rows[0] });
  // Physical OIDs/relfilenodes detect table/index rebuilds, not just equal DDL.
  result.objects = (await client.query(`SELECT c.relname,c.relkind,c.oid::text,c.relfilenode::text FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p','i','S') AND c.relname<>'_prisma_migrations'
    AND NOT EXISTS(SELECT 1 FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid WHERE i.indexrelid=c.oid AND t.relname='_prisma_migrations') ORDER BY c.relname`)).rows;
  return result;
}

async function ledger(client: Client, expectedChecksum: string): Promise<boolean> {
  // Read pg_class under this statement's snapshot, rather than a previously
  // cached negative regclass lookup while another connection creates the ledger.
  if (!(await client.query<{ present: boolean }>("SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='_prisma_migrations' AND c.relkind='r') AS present")).rows[0]!.present) return false;
  const rows = (await client.query<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>(
    'SELECT migration_name,checksum,finished_at,rolled_back_at FROM public._prisma_migrations')).rows;
  if (!rows.length) return false;
  if (rows.length !== 1 || rows[0]!.migration_name !== baselineName || rows[0]!.checksum !== expectedChecksum || !rows[0]!.finished_at || rows[0]!.rolled_back_at) throw new Error('Adoption refused: unexpected Prisma migration history');
  return true;
}

export async function adoptExisting(url: string, options: { apply?: boolean; acknowledgeBackup?: boolean; expectedDatabase?: string; root?: string } = {}) {
  const parsed = new URL(url), root = options.root ?? resolve('.');
  if (!['postgresql:','postgres:'].includes(parsed.protocol)) throw new Error('Adoption refused: PostgreSQL URL required');
  if (options.apply && (!options.acknowledgeBackup || options.expectedDatabase !== decodeURIComponent(parsed.pathname.slice(1)))) throw new Error('Adoption refused: explicit database name and backup acknowledgement required');
  const expected = JSON.parse(readFileSync(resolve(root,'test/reference/schema-0009.json'),'utf8')) as SchemaSnapshot;
  const checksum = createHash('sha256').update(readFileSync(resolve(root,'prisma/migrations',baselineName,'migration.sql'))).digest('hex');
  assertSchemaEqual(expected,await schemaSnapshot(url));
  const client = new Client({ connectionString: url }); await client.connect();
  let transaction = false;
  try {
    await client.query(options.apply ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); transaction = true;
    await client.query("SET LOCAL timezone='UTC'"); await client.query("SET LOCAL lock_timeout='5s'");
    if (options.apply) {
      if (!(await client.query<{ acquired: boolean }>('SELECT pg_try_advisory_xact_lock(13130009) AS acquired')).rows[0]!.acquired) throw new Error('Adoption refused: another adoption is running');
      // The operator must stop writers before adoption. SHARE locks additionally
      // prevent concurrent DML/DDL through validation and ledger-only resolution.
      await client.query('LOCK TABLE '+expected.tables.map(table => 'public.'+identifier(String(table.table_name))).join(',')+' IN SHARE MODE');
      assertSchemaEqual(expected,await schemaSnapshot(url));
    }
    const version = (await client.query<{ version_num: string }>('SELECT version_num FROM public.alembic_version')).rows;
    if (version.length !== 1 || version[0]!.version_num !== historicalHead) throw new Error('Adoption refused: exact historical Alembic 0009 head required');
    const already = await ledger(client,checksum), before = await dataFingerprint(client);
    if (!already && options.apply) {
      const result = spawnSync(process.execPath,[resolve(root,'node_modules/prisma/build/index.js'),'migrate','resolve','--applied',baselineName],
        { cwd: root,env: { ...process.env,DATABASE_URL: url },encoding: 'utf8',windowsHide: true,timeout: 60000,maxBuffer: 1048576 });
      // Child output may contain a connection string; never forward it.
      if (result.status !== 0) throw new Error('Adoption failed: Prisma baseline resolution did not complete; inspect migration status before retrying');
      if (!await ledger(client,checksum)) throw new Error('Adoption failed: migration ledger was not recorded');
    }
    assertSchemaEqual(expected,await schemaSnapshot(url));
    const after = await dataFingerprint(client);
    if (!isDeepStrictEqual(before,after)) throw new Error('Adoption failed: data, sequence, or physical relation fingerprint changed');
    await client.query('COMMIT'); transaction = false;
    return { status: already ? 'already_adopted' : options.apply ? 'adopted' : 'eligible',baseline: baselineName,
      application_tables: before.tables.filter(table => table.table !== 'alembic_version').length,
      rows_verified: before.tables.reduce((total,table) => total+table.rows,0),schema_unchanged: true,data_unchanged: true,physical_relations_unchanged: true };
  } finally {
    if (transaction) await client.query('ROLLBACK').catch(() => {});
    await client.end();
  }
}
