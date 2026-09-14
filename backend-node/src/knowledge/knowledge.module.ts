import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Controller, Get, HttpCode, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Actor, CurrentUser } from '../auth/auth.guard';
import { idPipe } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { ResourcesModule } from '../resources/resources.module';
import { ExtractionRunner } from './extraction.runner';
import { KnowledgeService } from './knowledge.service';

@ApiTags('Private document indexing') @ApiBearerAuth() @Controller('resources/:resource_id/files/:file_id/knowledge')
class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}
  @ResponseContract(Read.KnowledgeStatus, 200)
  @Get() status(@CurrentUser() user: Actor, @Param('resource_id',idPipe) resource: number, @Param('file_id',idPipe) file: number) { return this.knowledge.status(user,resource,file); }
  @ResponseContract(Read.KnowledgeStatus, 200)
  @Post() @HttpCode(200) @RateLimit('knowledge')
  index(@CurrentUser() user: Actor, @Param('resource_id',idPipe) resource: number, @Param('file_id',idPipe) file: number) { return this.knowledge.index(resource,file,user); }
}
@Module({ imports: [ResourcesModule],controllers: [KnowledgeController],providers: [ExtractionRunner,KnowledgeService],exports: [KnowledgeService,ExtractionRunner] })
export class KnowledgeModule {}
