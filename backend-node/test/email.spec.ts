import { readFile } from 'node:fs/promises';
import { email } from '../src/auth/auth.schemas';

test('matches frozen reference international email acceptance and canonicalization', async () => {
  const cases = JSON.parse(await readFile('test/reference/email-cases.json','utf8')) as { input: string; normalized: string | null }[];
  const mismatches: unknown[] = [];
  for (const item of cases) {
    const result = email.safeParse(item.input), actual = result.success ? result.data : null;
    if (actual !== item.normalized) mismatches.push({ input: item.input,expected: item.normalized,actual });
  }
  // Only generated synthetic addresses, never account data or tokens.
  expect(mismatches).toEqual([]);
  expect(cases.length).toBeGreaterThan(1000);
});
