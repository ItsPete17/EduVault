import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Controller, Get, Module, Res } from '@nestjs/common';
import { ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Configuration } from '../config/settings';
import { Database } from '../database/database.module';
import { PrivateStorage } from '../storage/storage.module';
import { Public } from '../auth/auth.guard';

@Public()
@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(private readonly configuration: Configuration, private readonly database: Database, private readonly storage: PrivateStorage) {}
  @ResponseContract(Read.HealthResponse, 200)
  @Get('health')
  health() { return { status: 'ok', service: this.configuration.value.appName }; }
  @ResponseContract(Read.ReadinessResponse, 200)
  @Get('ready')
  @ApiResponse({ status: 503, description: 'A dependency is unavailable; no connection credentials or private paths are disclosed.' })
  async ready(@Res({ passthrough: true }) response: Response) {
    let database = false;
    try { await this.database.$queryRaw`SELECT 1`; database = true; } catch { /* safe dependency check */ }
    const storage = await this.storage.ready();
    const ready = database && storage;
    response.status(ready ? 200 : 503);
    return { status: ready ? 'ready' : 'not_ready', service: this.configuration.value.appName,
      checks: { database: database ? 'ok' : 'unavailable', storage: storage ? 'ok' : 'unavailable' } };
  }
}
@Module({ controllers: [HealthController] })
export class HealthModule {}
