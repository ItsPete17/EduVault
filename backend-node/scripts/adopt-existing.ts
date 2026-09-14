import 'dotenv/config';
import { parseArgs } from 'node:util';
import { adoptExisting } from './lib/adoption';

async function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean' },'acknowledge-backup': { type: 'boolean' },'expect-database': { type: 'string' },'dry-run': { type: 'boolean' } },strict: true });
  if (values.apply && values['dry-run']) throw new Error('Choose either dry-run or apply');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  // Default is read-only. This tool is never invoked by application startup.
  const result = await adoptExisting(process.env.DATABASE_URL,{ apply: values.apply,acknowledgeBackup: values['acknowledge-backup'],expectedDatabase: values['expect-database'] });
  console.log(JSON.stringify(result));
}
main().catch(error => {
  console.error(error instanceof Error && /^(Adoption |Schema drift|Choose either|DATABASE_URL is required)/.test(error.message)
    ? error.message : 'Adoption refused or failed; private connection details and database values suppressed');
  process.exitCode = 1;
});
