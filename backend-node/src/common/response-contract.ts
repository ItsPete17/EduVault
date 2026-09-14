import { applyDecorators, CallHandler, ExecutionContext, NestInterceptor, UseInterceptors } from '@nestjs/common';
import { ApiResponse, SchemaObject } from '@nestjs/swagger';
import { Response } from 'express';
import { map } from 'rxjs';
import { z } from 'zod';

class ContractResponseInterceptor implements NestInterceptor {
  constructor(private readonly schema: z.ZodType) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((value: unknown) => {
      const response = context.switchToHttp().getResponse<Response>();
      if (response.headersSent) return value;
      // Unexpected output fails closed through the safe exception filter. Zod
      // errors/inputs never cross the HTTP boundary or enter application logs.
      const result = this.schema.parse(value);
      if (result === null) { response.json(null); return undefined; }
      return result;
    }));
  }
}

export function ResponseContract(schema: z.ZodType, status = 200): MethodDecorator {
  const document = z.toJSONSchema(schema,{ io: 'output',unrepresentable: 'any',target: 'openapi-3.0' });
  return applyDecorators(ApiResponse({ status,schema: document as SchemaObject }),UseInterceptors(new ContractResponseInterceptor(schema)));
}
