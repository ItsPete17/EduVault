import { Client } from 'pg';
import { isDeepStrictEqual } from 'node:util';

// Catalog expressions preserve SQL semantics, constraint names/delete actions,
// partial/expression/GIN indexes and generated columns that Prisma cannot model.
const queries = {
  tables: `SELECT c.relname AS table_name, c.relkind, c.relpersistence, c.relrowsecurity,
    c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname <> '_prisma_migrations' ORDER BY 1`,
  // attnum is physical history: DROP COLUMN leaves attisdropped tombstones and
  // later live columns keep their higher attnums. Number only visible rows in
  // physical order so the snapshot represents strict logical live-column order.
  // Every live attribute remains compared below; only tombstone gaps disappear.
  columns: `SELECT c.relname AS table_name,a.attname AS column_name,
    row_number() OVER (PARTITION BY c.oid ORDER BY a.attnum)::integer AS ordinal,
    format_type(a.atttypid,a.atttypmod) AS data_type,a.attnotnull AS not_null,
    a.attidentity AS identity,a.attgenerated AS generated,
    pg_get_expr(d.adbin,d.adrelid) AS default_expression,
    CASE WHEN a.attcollation=0 THEN NULL ELSE a.attcollation::regcollation::text END AS collation
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname <> '_prisma_migrations'
    AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`,
  constraints: `SELECT c.relname AS table_name,k.conname AS name,k.contype AS type,
    pg_get_constraintdef(k.oid,true) AS definition,k.condeferrable,k.condeferred,k.convalidated,
    k.confupdtype,k.confdeltype,k.confmatchtype
    FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname <> '_prisma_migrations' ORDER BY 1,2`,
  indexes: `SELECT c.relname AS table_name,i.relname AS name,pg_get_indexdef(x.indexrelid) AS definition,
    x.indisvalid,x.indisready FROM pg_index x JOIN pg_class c ON c.oid=x.indrelid
    JOIN pg_class i ON i.oid=x.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname <> '_prisma_migrations' ORDER BY 1,2`,
  enums: `SELECT t.typname AS name,e.enumlabel AS value,e.enumsortorder AS ordinal
    FROM pg_type t JOIN pg_enum e ON t.oid=e.enumtypid JOIN pg_namespace n ON n.oid=t.typnamespace
    WHERE n.nspname='public' ORDER BY 1,3`,
  sequences: `SELECT sequencename,data_type,start_value,min_value,max_value,increment_by,cycle,cache_size
    FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename`,
};

export type SchemaSnapshot = Record<keyof typeof queries, Record<string, unknown>[]>;

export function canonicalDefinition(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  // PostgreSQL 18 dump/restore pushes varchar[] -> text[] casts into each
  // constant array element. Only this exact lossless string-literal pattern is
  // canonicalized. Names, values, order, predicates and all other casts remain.
  return value.replace(/ARRAY\[((?:'(?:[^']|'')*'::character varying(?:::text)?(?:, )?)+)\](?:::text\[\])?/g,
    (_match: string, elements: string) => `ARRAY[${elements.replaceAll('::character varying::text', '::character varying')}]::text[]`);
}

function comparable(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key, key === 'definition' ? canonicalDefinition(value) : value])));
}
export async function schemaSnapshot(url: string): Promise<SchemaSnapshot> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const entries: [string, Record<string, unknown>[]][] = [];
    for (const [key, query] of Object.entries(queries)) entries.push([key, (await client.query(query)).rows]);
    return Object.fromEntries(entries) as SchemaSnapshot;
  } finally { await client.end(); }
}

export function assertSchemaEqual(expected: SchemaSnapshot, actual: SchemaSnapshot): void {
  const drift = (Object.keys(queries) as (keyof typeof queries)[]).filter(key => !isDeepStrictEqual(comparable(expected[key]), comparable(actual[key])));
  if (drift.length) {
    for (const key of drift) {
      const expectedRows = expected[key].filter(row => !actual[key].some(other => isDeepStrictEqual(row, other)));
      const actualRows = actual[key].filter(row => !expected[key].some(other => isDeepStrictEqual(row, other)));
      console.error(JSON.stringify({ catalog: key, expected: expectedRows, actual: actualRows }, null, 2));
    }
    throw new Error(`Schema drift in: ${drift.join(', ')}`);
  }
}
