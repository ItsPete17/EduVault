import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Wire-compatible with the retained Python cryptography.Fernet cookies.
// Standard format: https://github.com/fernet/spec/blob/master/Spec.md
// Domain separation remains at each caller; never use access/refresh tokens.
export const cookieKey = (prefix: string, secret: string): Buffer => createHash('sha256').update(prefix + secret, 'utf8').digest();
export function fernetEncrypt(key: Buffer, plaintext: string, now = Math.floor(Date.now()/1000)): string {
  if (key.length !== 32) throw new Error('Invalid cookie key length');
  const header = Buffer.alloc(25);
  header[0] = 0x80;
  header.writeBigUInt64BE(BigInt(now), 1);
  randomBytes(16).copy(header, 9);
  const cipher = createCipheriv('aes-128-cbc', key.subarray(16), header.subarray(9));
  const message = Buffer.concat([header,cipher.update(plaintext,'utf8'),cipher.final()]);
  const signature = createHmac('sha256',key.subarray(0,16)).update(message).digest();
  // Python's urlsafe_b64encode retains padding.
  return Buffer.concat([message,signature]).toString('base64').replaceAll('+','-').replaceAll('/','_');
}
export function fernetDecrypt(key: Buffer, raw: string, ttl: number, now = Math.floor(Date.now()/1000)): string {
  if (key.length !== 32 || !raw || raw.length > 4096 || !/^[A-Za-z0-9_-]+={0,2}$/.test(raw)) throw new Error('Invalid cookie');
  const bytes = Buffer.from(raw,'base64url');
  if (bytes.length < 73 || bytes[0] !== 0x80 || (bytes.length-57)%16 !== 0) throw new Error('Invalid cookie');
  const timestamp = bytes.readBigUInt64BE(1);
  if (timestamp + BigInt(ttl) < BigInt(now) || timestamp > BigInt(now+60)) throw new Error('Invalid cookie');
  const content = bytes.subarray(0,-32), signature = bytes.subarray(-32);
  const expected = createHmac('sha256',key.subarray(0,16)).update(content).digest();
  if (!timingSafeEqual(signature,expected)) throw new Error('Invalid cookie');
  const decipher = createDecipheriv('aes-128-cbc',key.subarray(16),bytes.subarray(9,25));
  const decoded = Buffer.concat([decipher.update(bytes.subarray(25,-32)),decipher.final()]);
  return new TextDecoder('utf-8',{ fatal: true }).decode(decoded);
}
