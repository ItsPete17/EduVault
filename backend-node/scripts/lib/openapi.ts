import assert from 'node:assert/strict';
import { OpenAPIObject } from '@nestjs/swagger';

export function validateOpenApi(document: OpenAPIObject): number {
  assert.match(document.openapi,/^3\./); assert.ok(document.info.title && document.info.version);
  const ids = new Set<string>(); let operations = 0;
  for (const [path,entry] of Object.entries(document.paths)) {
    assert.ok(path.startsWith('/'));
    for (const method of ['get','post','put','patch','delete','head','options'] as const) {
      const operation = entry[method]; if (!operation) continue; operations++;
      assert.ok(operation.operationId && !ids.has(operation.operationId)); ids.add(operation.operationId);
      assert.ok(Object.keys(operation.responses).some(status => /^[2-5]\d\d$/.test(status)));
      for (const security of operation.security ?? []) for (const name of Object.keys(security)) assert.ok(document.components?.securitySchemes?.[name],'Undefined security scheme');
      for (const match of path.matchAll(/\{([^}]+)\}/g)) assert.ok(operation.parameters?.some(parameter => !('$ref' in parameter) && parameter.name === match[1] && parameter.in === 'path' && parameter.required),'Undeclared path parameter: '+method+' '+path+' '+match[1]);
    }
  }
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    if ('$ref' in value) {
      assert.equal(typeof value.$ref,'string'); assert.ok((value.$ref as string).startsWith('#/'),'External schema references are not expected');
      let target: unknown = document;
      for (const name of (value.$ref as string).slice(2).split('/').map(part => part.replaceAll('~1','/').replaceAll('~0','~'))) {
        assert.ok(target && typeof target === 'object' && name in target,'Unresolved schema reference'); target = (target as Record<string,unknown>)[name];
      }
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(document); assert.ok(operations > 0); return operations;
}
