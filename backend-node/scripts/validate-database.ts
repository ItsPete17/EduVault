import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { validationEnvironment, withDisposable } from './lib/disposable';
import { assertSchemaEqual, schemaSnapshot, SchemaSnapshot } from './lib/schema';

async function main() {
  const environment = validationEnvironment();
  const expected = JSON.parse(readFileSync('test/fixtures/schema-0009.json', 'utf8')) as SchemaSnapshot;
  await withDisposable(environment.DATABASE_URL!, 'fresh', async databaseUrl => {
    const deployed = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
      env: { ...environment, DATABASE_URL: databaseUrl }, windowsHide: true, encoding: 'utf8',
    });
    if (deployed.status !== 0) {
      let output = deployed.stdout + deployed.stderr;
      const secrets = [databaseUrl, ...Object.entries(environment).filter(([key]) => /SECRET|PASSWORD|TOKEN|KEY|URL/i.test(key)).map(([,value]) => value)];
      for (const secret of secrets) if (secret) output = output.replaceAll(secret, '[redacted]');
      output = output.replace(/postgres(?:ql)?[^\s"']*:\/\/[^\s"']+/g, '[redacted database URL]');
      console.error(output);
      throw new Error('Fresh Prisma deployment failed');
    }
    assertSchemaEqual(expected, await schemaSnapshot(databaseUrl));
    console.log('PASS: Node-only fresh Prisma baseline equals real Alembic 0009 schema');
    console.log('Compared tables, columns/types/defaults/nullability/generated expressions, constraints/delete actions, indexes, enums and sequences');
  });
}
main().catch(error => {
  // Messages originate from our fixed checks, never from a database/provider exception.
  console.error(error instanceof Error && /^(Schema drift|Fresh Prisma)/.test(error.message) ? error.message : 'Database validation failed; private connection details suppressed');
  process.exitCode = 1;
});
