import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { hashPassword, verifyPassword } from '../src/auth/security';

test('new Node Argon2 credentials remain recognizable and verifiable by the historical Python password library', async () => {
  const passphrase = 'Synthetic Phase13 password compatibility';
  const encoded = await hashPassword(passphrase);
  expect(encoded).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
  expect(await verifyPassword(passphrase,encoded)).toBe(true);
  expect(await verifyPassword('incorrect synthetic password',encoded)).toBe(false);
  // Reference tooling only. Synthetic credentials travel through stdin, never
  // arguments, logs or files. Only boolean verification results leave Python.
  const probe = spawnSync(resolve('../backend/.venv/Scripts/python.exe'),['-c',
    'import sys,json; from pwdlib import PasswordHash; from pwdlib.hashers.argon2 import Argon2Hasher; p,h=json.load(sys.stdin); print(json.dumps([Argon2Hasher.identify(h),PasswordHash.recommended().verify(p,h)]))'],
    { input: JSON.stringify([passphrase,encoded]),encoding: 'utf8',windowsHide: true,timeout: 15000 });
  expect(probe.status).toBe(0); expect(JSON.parse(probe.stdout)).toEqual([true,true]);
});
