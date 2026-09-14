import { createServer } from 'node:http';
import { benchmarkBase, measure } from '../scripts/lib/benchmark';

test.each(['https://example.edu/api/v1','http://user:secret@localhost/api/v1','http://127.0.0.1/?token=secret','http://127.0.0.1/#token','file:///private'])('benchmark rejects non-loopback or credential-bearing targets', value => {
  expect(() => benchmarkBase(value)).toThrow();
});
test('read-only benchmark uses only fixed GET operations, bounded samples and never follows redirects', async () => {
  const seen: string[] = [];
  const server = createServer((request,response) => {
    seen.push(request.method+' '+request.url);
    expect(request.headers.authorization).toBeUndefined(); expect(request.headers.cookie).toBeUndefined();
    if (request.url?.endsWith('/health')) response.writeHead(302,{ Location: 'https://example.edu/must-not-follow' });
    response.end('{}');
  });
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  try {
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Test listener unavailable');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    await expect(measure(base,31)).rejects.toThrow();
    const results = await measure(base,2);
    expect(seen).toHaveLength(8); expect(seen.every(path => path.startsWith('GET /api/v1/'))).toBe(true);
    expect(results[0]!.statuses).toEqual([302,302]); expect(results[1]!.statuses).toEqual([200,200]);
    for (const row of results) { expect(row.min_ms).toBeLessThanOrEqual(row.median_ms); expect(row.p95_ms).toBe(row.max_ms); }
  } finally { await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve())); }
});
