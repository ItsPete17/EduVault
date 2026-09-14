import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Controller, Delete, Get, HttpCode, Module, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Actor, CurrentUser } from '../auth/auth.guard';
import { idPipe, pageQuery, QueryContract } from '../common/validation';
import { ResourcesModule } from '../resources/resources.module';
import { HistoryQuery, HistoryService } from './history.service';

const querySchema = pageQuery.extend({ sort: z.enum(['newest', 'oldest']).default('newest') });
@ApiTags('Personal histories and saved resources')
@Controller()
export class HistoriesController {
  constructor(private readonly history: HistoryService) {}
  @ResponseContract(Read.ViewRecordRead, 200)
  @Post('resources/:resource_id/views') @HttpCode(200)
  recordView(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number) { return this.history.recordView(user, id); }
  @ResponseContract(Read.ViewHistoryPage, 200)
  @Get('view-history')
  views(@CurrentUser() user: Actor, @QueryContract(querySchema) query: HistoryQuery) { return this.history.views(user, query); }
  @ResponseContract(Read.DownloadHistoryPage, 200)
  @Get('download-history')
  downloads(@CurrentUser() user: Actor, @QueryContract(querySchema) query: HistoryQuery) { return this.history.downloads(user, query); }
  @ResponseContract(Read.SavedResourcePage, 200)
  @Get('saved-resources')
  saved(@CurrentUser() user: Actor, @QueryContract(querySchema) query: HistoryQuery) { return this.history.saved(user, query); }
  @ResponseContract(Read.SavedResourceStatus, 200)
  @Get('saved-resources/status')
  status(@CurrentUser() user: Actor, @QueryContract(z.string().min(1).max(1000), 'resource_ids') value: string) { return this.history.savedStatus(user, value); }
  @ResponseContract(Read.SavedResourceRead, 201)
  @Post('saved-resources/:resource_id')
  save(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number) { return this.history.save(user, id); }
  @Delete('saved-resources/:resource_id') @HttpCode(204)
  remove(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number) { return this.history.removeSaved(user, id); }
}
@Module({ imports: [ResourcesModule], controllers: [HistoriesController], providers: [HistoryService], exports: [HistoryService] })
export class HistoriesModule {}
