import { ModulesContainer } from '@nestjs/core';
import { OpenAPIObject } from '@nestjs/swagger';

// The global authentication guard is intentionally independent of Swagger.
// Derive its documentation from the same controller/method metadata, including
// optional public catalog authentication and the separate media cookie scheme.
export function documentAuthentication(document: OpenAPIObject, modules: ModulesContainer): void {
  const modes = new Map<string,'optional'|'public'|undefined>();
  for (const module of modules.values()) for (const controller of module.controllers.values()) {
    const type = controller.metatype;
    if (!type?.prototype) continue;
    for (const method of Object.getOwnPropertyNames(type.prototype)) {
      if (method === 'constructor' || typeof type.prototype[method] !== 'function') continue;
      modes.set(type.name+'_'+method,Reflect.getMetadata('auth:public',type.prototype[method]) ?? Reflect.getMetadata('auth:public',type));
    }
  }
  for (const path of Object.values(document.paths)) for (const method of ['get','post','put','patch','delete','options','head'] as const) {
    const operation = path[method];
    if (!operation?.operationId || !modes.has(operation.operationId)) continue;
    const mode = modes.get(operation.operationId);
    const cookie = operation.security?.filter(requirement => Object.keys(requirement).some(name => name === 'eduvault_media' || name === 'eduvault_refresh'));
    operation.security = cookie?.length ? cookie : mode === 'public' ? [] : mode === 'optional' ? [{},{ bearer: [] }] : [{ bearer: [] }];
  }
}

// Match the retained FastAPI documentation entry point. ReDoc fetches only the
// public generated specification; no cookie/token is embedded in its URL.
export const redocHtml = '<!DOCTYPE html><html><head><title>EduVault API - ReDoc</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;padding:0}</style></head><body><redoc spec-url="/openapi.json"></redoc><script src="https://cdn.jsdelivr.net/npm/redoc@2/bundles/redoc.standalone.js"></script></body></html>';
