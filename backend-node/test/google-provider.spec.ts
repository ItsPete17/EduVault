import { createHash } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Configuration, parseSettings } from '../src/config/settings';
import { GoogleProvider } from '../src/auth/google.provider';

describe('Google OIDC validation with synthetic signed tokens and no network', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>, other: Awaited<ReturnType<typeof generateKeyPair>>;
  const clientId = 'synthetic-client-id', access = 'synthetic-google-access', nonce = 'synthetic-nonce', verifier = 'a'.repeat(43), state = 'synthetic-state';
  const configuration = { value: parseSettings({ DATABASE_URL: 'postgresql://test:test@localhost/disposable',GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: 'synthetic-client-secret',GOOGLE_REDIRECT_URI: 'http://localhost:8000/api/v1/auth/google/callback' }) } as Configuration;
  beforeAll(async () => { key = await generateKeyPair('RS256'); other = await generateKeyPair('RS256'); });
  afterEach(() => jest.restoreAllMocks());
  async function mockToken(overrides: Record<string,unknown> = {}, invalidSignature = false) {
    const now = Math.floor(Date.now()/1000);
    const encoded = await new SignJWT({ iss: 'https://accounts.google.com',aud: clientId,sub: 'google-subject',iat: now,exp: now+300,nonce,
      email: 'GOOGLE@example.edu',email_verified: true,name: 'Google Student',at_hash: createHash('sha256').update(access).digest().subarray(0,16).toString('base64url'),...overrides })
      .setProtectedHeader({ alg: 'RS256',kid: 'synthetic-key' }).sign(invalidSignature ? other.privateKey : key.privateKey);
    const publicKey = await exportJWK(key.publicKey);
    return jest.spyOn(globalThis,'fetch').mockImplementation(async (input,init) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        const body = new URLSearchParams(String(init?.body));
        expect(body.get('code')).toBe('synthetic-code'); expect(body.get('code_verifier')).toBe(verifier);
        expect(body.get('client_secret')).toBe('synthetic-client-secret'); expect(init?.redirect).toBe('error');
        return Response.json({ access_token: access,token_type: 'Bearer',id_token: encoded,expires_in: 300 });
      }
      if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [{ ...publicKey,kid: 'synthetic-key',alg: 'RS256',use: 'sig' }] });
      throw new Error('Unexpected external endpoint');
    });
  }
  test.each(['https://accounts.google.com','accounts.google.com'])('accepts only verified claims for documented issuer %s without re-exchanging the code', async issuer => {
    const fetch = await mockToken({ iss: issuer });
    const profile = await new GoogleProvider(configuration).exchange('synthetic-code',state,nonce,verifier);
    expect(profile).toEqual({ subject: 'google-subject',email: 'google@example.edu',name: 'Google Student' });
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('/token'))).toHaveLength(1);
  });
  test.each([
    ['issuer',{ iss: 'https://attacker.invalid' }],['audience',{ aud: 'wrong-client' }],['nonce',{ nonce: 'wrong-nonce' }],
    ['unverified email',{ email_verified: false }],['string verified flag',{ email_verified: 'true' }],['invalid email',{ email: 'not-an-email' }],
    ['empty subject',{ sub: '' }],['long subject',{ sub: 'x'.repeat(256) }],['authorized party',{ azp: 'wrong-client' }],
    ['multiple audiences without authorized party',{ aud: [clientId,'other-client'] }],['access-token binding',{ at_hash: 'wrong-hash' }],
    ['expiration',{ exp: Math.floor(Date.now()/1000)-120 }],['future issue time',{ iat: Math.floor(Date.now()/1000)+3600 }],
  ])('rejects invalid %s', async (_name,claims) => {
    await mockToken(claims as Record<string,unknown>);
    await expect(new GoogleProvider(configuration).exchange('synthetic-code',state,nonce,verifier)).rejects.toThrow();
  });
  test('rejects a forged signature even when every claim is valid', async () => {
    await mockToken({},true);
    await expect(new GoogleProvider(configuration).exchange('synthetic-code',state,nonce,verifier)).rejects.toThrow();
  });
  test('authorization uses state, nonce, PKCE S256 and the fixed callback without transmitting secrets', async () => {
    const fetch = jest.spyOn(globalThis,'fetch');
    const url = new URL(await new GoogleProvider(configuration).authorizationUrl(state,nonce,verifier));
    expect(url.origin+url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('code_challenge')).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256'); expect(url.searchParams.get('nonce')).toBe(nonce);
    expect(url.searchParams.get('state')).toBe(state); expect(url.href).not.toContain('synthetic-client-secret');
    expect(url.href).not.toContain(verifier); expect(fetch).not.toHaveBeenCalled();
  });
});
