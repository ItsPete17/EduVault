import { parseArgs } from 'node:util';
import { measure } from './lib/benchmark';

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { 'base-url': { type: 'string',default: 'http://127.0.0.1:8000/api/v1' },samples: { type: 'string',default: '5' } } });
  const results = await measure(values['base-url'],Number(values.samples));
  console.log(JSON.stringify({ kind: 'development_smoke',results },null,2));
  if (results.some(row => row.statuses.some(code => code !== 200))) process.exitCode = 1;
}
main().catch(() => { console.error('Benchmark failed. Use a loopback API URL without credentials and 1–30 samples.'); process.exitCode = 1; });
