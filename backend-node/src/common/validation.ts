import { applyDecorators, ArgumentMetadata, PipeTransform, Query } from '@nestjs/common';
import { ApiBody, ApiQuery, SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiError } from './errors';
import { normalizeSpacing } from './text';

export class SchemaPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}
  transform(value: unknown, metadata: ArgumentMetadata): z.output<T> {
    // Existing API queries are scalar (including comma-separated resource_ids).
    // Starlette selects the final repeated value; Express otherwise supplies an
    // array. Do not apply this normalization to JSON bodies or path parameters.
    if (metadata.type === 'query') {
      const last = (item: unknown) => Array.isArray(item) ? item.at(-1) : item;
      value = metadata.data ? last(value) : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([key,item]) => [key,last(item)])) : value;
    }
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new ApiError(422, result.error.issues.flatMap(issue => {
      const loc = [metadata.type === 'param' ? 'path' : metadata.type, ...(metadata.data ? [metadata.data] : []), ...issue.path];
      if (issue.code === 'unrecognized_keys') return issue.keys.map(key => ({ loc: [...loc,key],msg: 'Extra inputs are not permitted',type: 'extra_forbidden' }));
      let msg = issue.message, type: string = issue.code;
      const input = issue.path.reduce<unknown>((current,key) => current && typeof current === 'object' ? (current as Record<PropertyKey,unknown>)[key] : undefined,value);
      if (issue.code === 'invalid_type') {
        if (input === undefined) { msg = 'Field required'; type = 'missing'; }
        else if (issue.expected === 'string') { msg = 'Input should be a valid string'; type = 'string_type'; }
        else if (issue.expected === 'object') { msg = 'Input should be a valid dictionary or object to extract fields from'; type = 'model_attributes_type'; }
      } else if (issue.code === 'custom') { msg = (issue.params?.email ? '' : 'Value error, ')+issue.message; type = 'value_error'; }
      else if ((issue.code === 'too_small' || issue.code === 'too_big') && issue.origin === 'string') {
        const small = issue.code === 'too_small', bound = small ? issue.minimum : issue.maximum;
        msg = `String should have ${small ? 'at least' : 'at most'} ${bound} character${bound === 1 ? '' : 's'}`;
        type = small ? 'string_too_short' : 'string_too_long';
      }
      return [{ loc,msg,type }];
    }));
  }
}
export function BodyContract(schema: z.ZodType) {
  // The request schemas attached to real controllers also generate Swagger.
  const document = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', target: 'openapi-3.0' });
  // Zod's return type includes non-OpenAPI targets; target above narrows runtime output.
  return applyDecorators(ApiBody({ schema: document as SchemaObject }));
}
export function QueryContract(schema: z.ZodType, name?: string): ParameterDecorator {
  const input = z.toJSONSchema(schema, { io: 'input',unrepresentable: 'any',target: 'openapi-3.0' }) as SchemaObject;
  const output = z.toJSONSchema(schema, { io: 'output',unrepresentable: 'any',target: 'openapi-3.0' }) as SchemaObject;
  return (target,property,index) => {
    if (property === undefined) throw new Error('QueryContract requires a controller method');
    const descriptor = Object.getOwnPropertyDescriptor(target,property)!;
    if (name) {
      Query(name,new SchemaPipe(schema))(target,property,index);
      ApiQuery({ name,required: !schema.safeParse(undefined).success,schema: { ...output,...input } })(target,property,descriptor);
    } else {
      Query(new SchemaPipe(schema))(target,property,index);
      for (const [field,definition] of Object.entries(input.properties ?? {})) {
        ApiQuery({ name: field,required: input.required?.includes(field) ?? false,
          schema: { ...output.properties?.[field],...definition } })(target,property,descriptor);
      }
    }
  };
}
export const positiveId = z.coerce.number().int().positive().max(2147483647);
// Existing path IDs are signed integers; missing/negative IDs reach safe 404s.
export const idPipe = new SchemaPipe(z.coerce.number().int().min(-2147483648).max(2147483647));
export const queryBoolean = z.preprocess(value => typeof value === 'string' ? ({ true: true, false: false, '1': true, '0': false, yes: true, no: false, on: true, off: false }[value.toLowerCase()]) : value === 1 ? true : value === 0 ? false : value, z.boolean());
export const pageQuery = z.object({ search: z.string().max(200).transform(value => value.trim() || undefined).optional(), page: z.coerce.number().int().min(1).default(1), size: z.coerce.number().int().min(1).max(100).default(20) });
export type PageQuery = z.infer<typeof pageQuery>;
export function page<T>(items: T[], query: { page: number; size: number }, total: number) { return { items, page: query.page, size: query.size, total, pages: Math.ceil(total / query.size) }; }
export const searchPattern = (value: string) => `%${value.replace(/[\\%_]/g, match => `\\${match}`)}%`;
export const cleanText = normalizeSpacing;
