import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Actor, CurrentUser } from '../auth/auth.guard';
import { BodyContract, idPipe, pageQuery, PageQuery, SchemaPipe, QueryContract } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { DiscussionService } from './discussion.service';
import { moderationInput, ModerationInput, questionEdit, QuestionEdit, questionInput, QuestionInput, questionQuery, QuestionQuery, replyInput } from './discussion.schemas';

@ApiTags('Resource discussions') @ApiBearerAuth() @Controller()
export class DiscussionsController {
  constructor(private readonly discussions: DiscussionService) {}
  @ResponseContract(Read.Page_QuestionRead_, 200)
  @Get('resources/:resource_id/questions')
  questions(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @QueryContract(questionQuery) query: QuestionQuery) { return this.discussions.questions(user, query, id); }
  @ResponseContract(Read.Page_QuestionRead_, 200)
  @Get('courses/:course_id/questions')
  courseQuestions(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @QueryContract(questionQuery) query: QuestionQuery) { return this.discussions.questions(user, query, undefined, id); }
  @ResponseContract(Extra.Identifier, 201)
  @Post('resources/:resource_id/questions') @RateLimit('question') @BodyContract(questionInput)
  ask(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Body(new SchemaPipe(questionInput)) data: QuestionInput) { return this.discussions.ask(user, id, data); }
  @Put('questions/:question_id') @HttpCode(204) @BodyContract(questionEdit)
  edit(@CurrentUser() user: Actor, @Param('question_id', idPipe) id: number, @Body(new SchemaPipe(questionEdit)) data: QuestionEdit) { return this.discussions.editQuestion(user, id, data); }
  @Patch('questions/:question_id') @HttpCode(204) @BodyContract(moderationInput)
  moderate(@CurrentUser() user: Actor, @Param('question_id', idPipe) id: number, @Body(new SchemaPipe(moderationInput)) data: ModerationInput) { return this.discussions.moderate(user, id, data); }
  @ResponseContract(Read.Page_ReplyRead_, 200)
  @Get('questions/:question_id/replies')
  replies(@CurrentUser() user: Actor, @Param('question_id', idPipe) id: number, @QueryContract(pageQuery) query: PageQuery) { return this.discussions.replies(user, id, query); }
  @ResponseContract(Extra.Identifier, 201)
  @Post('questions/:question_id/replies') @RateLimit('question') @BodyContract(replyInput)
  reply(@CurrentUser() user: Actor, @Param('question_id', idPipe) id: number, @Body(new SchemaPipe(replyInput)) data: z.infer<typeof replyInput>) { return this.discussions.reply(user, id, data.body); }
  @Put('replies/:reply_id') @HttpCode(204) @BodyContract(replyInput)
  editReply(@CurrentUser() user: Actor, @Param('reply_id', idPipe) id: number, @Body(new SchemaPipe(replyInput)) data: z.infer<typeof replyInput>) { return this.discussions.editReply(user, id, data.body); }
  @Delete('replies/:reply_id') @HttpCode(204)
  removeReply(@CurrentUser() user: Actor, @Param('reply_id', idPipe) id: number) { return this.discussions.editReply(user, id); }
}
