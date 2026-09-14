import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Actor, CurrentUser } from '../auth/auth.guard';
import { BodyContract, idPipe, SchemaPipe } from '../common/validation';
import { CoursesModule } from '../courses/courses.module';
import { AssistantHistory } from './assistant-history.service';
import { AssistantProvider } from './assistant.provider';
import { AssistantService } from './assistant.service';
import { AssistantQuery, assistantQuery } from './assistant.schemas';

@ApiTags('assistant') @ApiBearerAuth() @Controller('assistant')
class AssistantController {
  constructor(private readonly assistant: AssistantService,private readonly history: AssistantHistory) {}
  @ResponseContract(Extra.AssistantCapabilities, 200)
  @Get('capabilities') capabilities(@CurrentUser() user: Actor) { return this.assistant.capabilities(user); }
  @ResponseContract(Read.AssistantResponse, 200)
  @Post('query') @HttpCode(200) @BodyContract(assistantQuery)
  async query(@CurrentUser() user: Actor,@Body(new SchemaPipe(assistantQuery)) data: AssistantQuery) {
    const answer = await this.assistant.query(user,data);
    await this.history.record(user,data.question,answer);
    return answer;
  }
  @ResponseContract(Extra.AssistantHistoryEntry.array(), 200)
  @Get('history') recent(@CurrentUser() user: Actor) { return this.history.list(user); }
  @Delete('history/:exchange_id') @HttpCode(204)
  remove(@CurrentUser() user: Actor,@Param('exchange_id',idPipe) id: number) { return this.history.remove(user,id); }
}
@Module({ imports: [CoursesModule],controllers: [AssistantController],providers: [AssistantService,AssistantProvider,AssistantHistory] })
export class AssistantModule {}
