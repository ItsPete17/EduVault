import { decodeJwt, SignJWT } from 'jose';
import { Configuration } from '../src/config/settings';
import { progressInput } from '../src/media/media.service';
import { CatalogService } from '../src/catalog/catalog.service';
import { validateOpenApi } from '../scripts/lib/openapi';
import { isolated, registered, login, origin } from './support/context';

describe('HTTP and generated route contract', () => {
  jest.setTimeout(120000);
  test('real controllers expose the complete final API surface and do not publish the hidden root', () => isolated(async context => {
    const document = await context.api.get('/openapi.json').expect(200);
    expect(validateOpenApi(document.body)).toBeGreaterThan(94);
    const pairs = (paths: Record<string,Record<string,unknown>>) => Object.entries(paths).flatMap(([path,operations]) => Object.keys(operations).filter(method => ['get','post','put','patch','delete','options','head'].includes(method)).map(method => method.toUpperCase()+' '+path)).sort();
    expect(Object.keys(document.body.paths)).toHaveLength(94);
    expect(pairs(document.body.paths)).toEqual(expect.arrayContaining([
      'POST /api/v1/auth/register','POST /api/v1/auth/login','POST /api/v1/auth/forgot-password','POST /api/v1/auth/reset-password',
      'GET /api/v1/courses','POST /api/v1/courses','GET /api/v1/resources','POST /api/v1/resources',
      'GET /api/v1/resources/{resource_id}/files/{file_id}/preview','GET /api/v1/resources/{resource_id}/files/{file_id}/download',
      'GET /api/v1/resources/{resource_id}/files/{file_id}/stream','POST /api/v1/assistant/query',
    ]));
    expect(document.body.paths['/api/v1/auth/verification/resend']).toBeUndefined();
    expect(document.body.paths['/api/v1/auth/verify-email']).toBeUndefined();
    expect(document.body.paths['/']).toBeUndefined();
    expect(document.body.paths['/api/v1/assistant/query'].post.requestBody.content['application/json'].schema.properties.question).toMatchObject({ type: 'string',minLength: 1,maxLength: 2000 });
    expect(document.body.paths['/api/v1/auth/google/start'].post.requestBody.content['application/json'].schema.properties.purpose.enum).toEqual(['login','link']);
    const resourceQuery = document.body.paths['/api/v1/resources'].get.parameters;
    expect(resourceQuery.find((parameter: { name: string }) => parameter.name === 'page')).toMatchObject({ in: 'query',required: false,schema: { type: 'integer',default: 1,minimum: 1 } });
    expect(resourceQuery.find((parameter: { name: string }) => parameter.name === 'category_id')).toMatchObject({ in: 'query',schema: { type: 'integer' } });
    const resourceRead = document.body.paths['/api/v1/resources/{resource_id}'].get.responses['200'].content['application/json'].schema;
    expect(resourceRead.properties).toHaveProperty('uploader'); expect(resourceRead.properties).not.toHaveProperty('storage_path');
    const userRead = document.body.paths['/api/v1/auth/me'].get.responses['200'].content['application/json'].schema;
    expect(userRead.properties).toHaveProperty('email_verified_at'); expect(userRead.properties).not.toHaveProperty('hashed_password');
    expect(document.body.paths['/api/v1/auth/me'].get.security).toEqual([{ bearer: [] }]);
    expect(document.body.paths['/api/v1/resources'].get.security).toEqual([{}, { bearer: [] }]);
    expect(document.body.paths['/api/v1/auth/login'].post.security).toEqual([]);
    expect(document.body.paths['/api/v1/resources/{resource_id}/files/{file_id}/stream'].get.security).toEqual([{ eduvault_media: [] }]);
    expect(document.body.components.securitySchemes.eduvault_media).toMatchObject({ type: 'apiKey',in: 'cookie',name: 'eduvault_media' });
    expect(document.body.paths['/api/v1/auth/refresh'].post.security).toEqual([{ eduvault_refresh: [] }]);
    expect(document.body.paths['/api/v1/auth/google/callback'].get.responses).toHaveProperty('303');
    expect(document.body.paths['/api/v1/ready'].get.responses).toHaveProperty('503');
    const streaming = document.body.paths['/api/v1/resources/{resource_id}/files/{file_id}/stream'].get.responses;
    expect(streaming['206'].content['video/mp4'].schema).toEqual({ type: 'string',format: 'binary' });
    expect(streaming).toHaveProperty('416');
    await context.api.get('/docs/').expect(200);
    expect((await context.api.get('/redoc').expect(200)).text).toContain('spec-url="/openapi.json"');
  }));
  test('unexpected private output fields fail closed before JSON serialization', () => isolated(async context => {
    const catalog = context.app.get(CatalogService);
    jest.spyOn(catalog,'categories').mockResolvedValue([Object.assign({ id: 1,name: 'Safe category',slug: 'safe',description: null,created_at: new Date() },{ hashed_password: 'must-not-escape-the-contract' })]);
    const response = await context.api.get('/api/v1/categories').expect(500);
    expect(response.body.detail).toBe('An unexpected server error occurred.');
    expect(JSON.stringify(response.body)).not.toMatch(/hashed_password|must-not-escape/);
  }));
  test('preflight, JSON errors and current-session JWT validation preserve the safe HTTP boundary', () => isolated(async context => {
    const preflight = await context.api.options('/api/v1/resources').set('Origin',origin).set('Access-Control-Request-Method','POST').set('Access-Control-Request-Headers','authorization, content-type').expect(200);
    expect(preflight.text).toBe('OK');
    expect(preflight.headers).toMatchObject({ 'access-control-allow-origin': origin,'access-control-allow-credentials': 'true','access-control-max-age': '600',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS','access-control-allow-headers': 'Accept, Accept-Language, Authorization, Content-Language, Content-Type, X-Request-ID' });
    const denied = await context.api.options('/api/v1/resources').set('Origin','https://attacker.invalid').set('Access-Control-Request-Method','TRACE').set('Access-Control-Request-Headers','x-private').expect(400);
    expect(denied.text).toBe('Disallowed CORS origin, method, headers'); expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    const malformed = await context.api.post('/api/v1/auth/register').set('Content-Type','application/json').send('{"password":"private-not-logged",').expect(422);
    expect(malformed.body.detail[0]).toMatchObject({ msg: 'JSON decode error',type: 'json_invalid' });
    expect(JSON.stringify(malformed.body)).not.toContain('private-not-logged'); expect(malformed.headers['x-request-id']).toBeDefined();
    const path = await context.api.get('/api/v1/categories/not-an-id').expect(422); expect(path.body.detail[0].loc[0]).toBe('path');
    await registered(context); const session = await login(context);
    const claims = decodeJwt(session.body.access_token), secret = new TextEncoder().encode(context.app.get(Configuration).value.secretKey);
    const future = await new SignJWT({ ...claims,iat: Math.floor(Date.now()/1000)+3600,exp: Math.floor(Date.now()/1000)+7200 }).setProtectedHeader({ alg: 'HS256' }).sign(secret);
    await context.api.get('/api/v1/account').auth(future,{ type: 'bearer' }).expect(401);
    const withoutIat = { ...claims }; delete withoutIat.iat;
    const legacy = await new SignJWT(withoutIat).setProtectedHeader({ alg: 'HS256' }).sign(secret);
    await context.api.get('/api/v1/account').auth(legacy,{ type: 'bearer' }).expect(200);
  }));
  test.each([null,'',[],{},'   '])('rejects malformed media position %p instead of coercing it to zero', value => {
    expect(progressInput.safeParse({ position_seconds: value }).success).toBe(false);
  });
});
