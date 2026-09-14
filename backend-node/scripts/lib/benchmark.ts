import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { performance } from 'node:perf_hooks';

export function benchmarkBase(value: string): string {
  const url = new URL(value);
  if (!['http:','https:'].includes(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash) {
    throw new Error('Use a loopback HTTP(S) API URL without credentials, query or fragment');
  }
  return url.toString().replace(/\/+$/,'');
}
export type Measurement = { operation: string; samples: number; statuses: number[]; min_ms: number; median_ms: number; p95_ms: number; max_ms: number };

function status(url: URL): Promise<number> {
  // Core HTTP ignores proxy environment variables, does not follow redirects,
  // and sends neither cookies nor Authorization. Bodies are drained, not kept.
  return new Promise(resolve => {
    let finished = false;
    const finish = (code: number) => { if (!finished) { finished = true; clearTimeout(timer); resolve(code); } };
    const call = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url,{ method: 'GET',agent: false },response => {
      let bytes = 0;
      response.on('data',(chunk: Buffer) => { bytes += chunk.length; if (bytes > 1048576) { finish(0); response.destroy(); call.destroy(); } });
      response.on('end',() => finish(response.statusCode ?? 0));
      response.on('error',() => finish(0));
    });
    const timer = setTimeout(() => { finish(0); call.destroy(); },5000);
    call.on('error',() => finish(0)); call.end();
  });
}

export async function measure(base: string, samples = 5): Promise<Measurement[]> {
  const root = benchmarkBase(base);
  if (!Number.isInteger(samples) || samples < 1 || samples > 30) throw new Error('samples must be between 1 and 30');
  const results: Measurement[] = [];
  for (const [operation,path] of [['health','/health'],['readiness','/ready'],['search','/resources?search=database&size=2'],['pagination','/resources?page=1&size=2&sort=newest']] as const) {
    const durations: number[] = [], statuses: number[] = [];
    for (let sample = 0; sample < samples; sample++) {
      const start = performance.now(); statuses.push(await status(new URL(root+path))); durations.push(performance.now()-start);
    }
    durations.sort((a,b) => a-b);
    const round = (value: number) => Math.round(value*1000)/1000;
    const middle = Math.floor(samples/2), median = samples%2 ? durations[middle]! : (durations[middle-1]!+durations[middle]!)/2;
    results.push({ operation,samples,statuses,min_ms: round(durations[0]!),median_ms: round(median),p95_ms: round(durations[Math.ceil(samples*.95)-1]!),max_ms: round(durations.at(-1)!) });
  }
  return results;
}
