import { Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import * as oidc from 'openid-client';
import { Configuration } from '../config/settings';
import { email } from './auth.schemas';

const authorizeEndpoint = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const keysEndpoint = 'https://www.googleapis.com/oauth2/v3/certs';
export type GoogleProfile = { subject: string; email: string; name: string };
export async function googleFetch(input: string | URL, init: RequestInit): Promise<Response> {
  if (![tokenEndpoint,keysEndpoint].includes(String(input))) throw new Error('Unsupported identity endpoint');
  const response = await fetch(input,{ ...init,redirect: 'error' });
  if (!response.body) throw new Error('Empty identity response');
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength;
      if (size > 256000) throw new Error('Identity response limit'); chunks.push(next.value); }
  } finally { await reader.cancel(); reader.releaseLock(); }
  return new Response(Buffer.concat(chunks),{ status: response.status,statusText: response.statusText,headers: response.headers });
}
@Injectable()
export class GoogleProvider {
  constructor(private readonly configuration: Configuration) {}
  private client(issuer = 'https://accounts.google.com') {
    const s = this.configuration.value;
    const client = new oidc.Configuration({ issuer,authorization_endpoint: authorizeEndpoint,token_endpoint: tokenEndpoint,jwks_uri: keysEndpoint,
      id_token_signing_alg_values_supported: ['RS256'],response_types_supported: ['code'] },s.googleClientId,
      { client_secret: s.googleClientSecret,id_token_signed_response_alg: 'RS256',[oidc.clockTolerance]: 60 },oidc.ClientSecretPost(s.googleClientSecret));
    client.timeout = 10;
    // Code-flow TLS validation alone is insufficient for EduVault's retained
    // signature-verification guarantee. Ask the library to verify the JWS too.
    oidc.enableNonRepudiationChecks(client);
    return client;
  }
  async authorizationUrl(state: string, nonce: string, verifier: string): Promise<string> {
    return oidc.buildAuthorizationUrl(this.client(),{ redirect_uri: this.configuration.value.googleRedirectUri,scope: 'openid email profile',
      response_type: 'code',state,nonce,code_challenge: await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method: 'S256',prompt: 'select_account' }).href;
  }
  async exchange(code: string, state: string, nonce: string, verifier: string): Promise<GoogleProfile> {
    const callback = new URL(this.configuration.value.googleRedirectUri);
    callback.searchParams.set('code',code); callback.searchParams.set('state',state);
    let cachedToken: Response | undefined;
    const deadline = AbortSignal.timeout(20000);
    const transport: oidc.CustomFetch = async (url,options) => {
      if (url === tokenEndpoint && cachedToken) return cachedToken.clone();
      const result = await googleFetch(url,{ ...options,signal: options.signal ? AbortSignal.any([options.signal,deadline]) : deadline });
      if (url === tokenEndpoint) cachedToken = result.clone();
      return result;
    };
    const exchange = async (issuer: string) => {
      const client = this.client(issuer); client[oidc.customFetch] = transport;
      return oidc.authorizationCodeGrant(client,callback,{ expectedState: state,expectedNonce: nonce,pkceCodeVerifier: verifier,idTokenExpected: true });
    };
    let tokens;
    try { tokens = await exchange('https://accounts.google.com'); }
    catch (error) {
      if (!cachedToken) throw error;
      // Google documents both exact issuer spellings. Revalidate the SAME
      // bounded response under the other fixed issuer, never exchange a code
      // twice or disable signature/audience/nonce/expiry validation.
      tokens = await exchange('accounts.google.com');
    }
    const claims = tokens.claims();
    if (!claims || claims.email_verified !== true || typeof claims.email !== 'string' || typeof claims.sub !== 'string' || !claims.sub || [...claims.sub].length > 255) throw new Error('Invalid verified Google profile');
    if (typeof claims.iat !== 'number' || claims.iat > Date.now()/1000+60 || (claims.azp !== undefined && claims.azp !== this.configuration.value.googleClientId)) throw new Error('Invalid Google claims');
    // The reference also validates at_hash when supplied in a code-flow token.
    // RS256 is the only accepted signing algorithm, hence SHA-256's left half.
    if (claims.at_hash !== undefined) {
      if (typeof claims.at_hash !== 'string') throw new Error('Invalid Google token binding');
      const actual = Buffer.from(claims.at_hash), expected = Buffer.from(createHash('sha256').update(tokens.access_token).digest().subarray(0,16).toString('base64url'));
      if (actual.length !== expected.length || !timingSafeEqual(actual,expected)) throw new Error('Invalid Google token binding');
    }
    return { subject: claims.sub,email: email.parse(claims.email.trim()),name: [...String(claims.name || 'Google Student')].slice(0,120).join('') };
  }
}
