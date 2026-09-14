import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Get, HttpCode, Module, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Actor, AuthRequest, CurrentUser, Public } from '../auth/auth.guard';
import { AuthenticationModule } from '../auth/auth.module';
import { BodyContract, idPipe, SchemaPipe } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { ResourcesModule } from '../resources/resources.module';
import { MediaService, progressInput, ProgressInput } from './media.service';

@ApiTags('Private media playback') @Controller('resources/:resource_id/files/:file_id')
class MediaController {
  constructor(private readonly media: MediaService) {}
  @ResponseContract(Extra.MediaSession, 200)
  @Post('stream-session') @HttpCode(200) @ApiBearerAuth() @RateLimit('media')
  issue(@CurrentUser() user: Actor, @Param('resource_id',idPipe) resource: number, @Param('file_id',idPipe) file: number,
    @Req() request: AuthRequest, @Res({ passthrough: true }) response: Response) { return this.media.issue(user,resource,file,request,response); }
  @Get('stream') @Public() @ApiCookieAuth('eduvault_media')
  @ApiResponse({ status: 200, description: 'Complete private MP4; current session and resource authorization rechecked.', content: { 'video/mp4': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 206, description: 'Single satisfiable byte range; no download or view event.', content: { 'video/mp4': { schema: { type: 'string', format: 'binary' } } }, headers: { 'Content-Range': { schema: { type: 'string' } }, 'Accept-Ranges': { schema: { type: 'string', enum: ['bytes'] } } } })
  @ApiResponse({ status: 416, description: 'Unsatisfiable or unsupported range.', headers: { 'Content-Range': { schema: { type: 'string' } } } })
  stream(@Param('resource_id',idPipe) resource: number, @Param('file_id',idPipe) file: number, @Req() request: Request, @Res() response: Response) { return this.media.stream(resource,file,request,response); }
  @ResponseContract(Read.MediaProgressRead.nullable(), 200)
  @Get('progress') @ApiBearerAuth()
  progress(@CurrentUser() user: Actor, @Param('resource_id',idPipe) resource: number, @Param('file_id',idPipe) file: number) {
    // ResponseContract validates the DTO and preserves an explicit JSON null.
    return this.media.progress(user,resource,file);
  }
  @ResponseContract(Read.MediaProgressRead, 200)
  @Put('progress') @ApiBearerAuth() @RateLimit('progress') @BodyContract(progressInput)
  update(@CurrentUser() user: Actor, @Param('resource_id',idPipe) resource: number, @Param('file_id',idPipe) file: number,
    @Body(new SchemaPipe(progressInput)) data: ProgressInput) { return this.media.update(user,resource,file,data); }
}
@Module({ imports: [ResourcesModule,AuthenticationModule], controllers: [MediaController], providers: [MediaService], exports: [MediaService] })
export class MediaModule {}
