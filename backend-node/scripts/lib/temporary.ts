import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';

// Accept only an exact mkdtemp child owned by this invocation. Never pass a
// configured storage/outbox directory or a parent workspace to this helper.
export async function removeOwnedTemporary(directory: string, prefix: string): Promise<void> {
  const target = resolve(directory);
  if (!/^eduvault-phase13-[a-z-]+-$/.test(prefix) || dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(prefix) || basename(target).length <= prefix.length) {
    throw new Error('Unsafe temporary cleanup target');
  }
  await rm(target,{ recursive: true });
}
