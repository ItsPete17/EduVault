import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Controller, Delete, Get, HttpCode, Module, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Actor, CurrentUser, Public, Roles } from '../auth/auth.guard';
import { idPipe } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { ResourcesModule } from '../resources/resources.module';
import { FileService } from './file.service';
import { KnowledgeModule } from '../knowledge/knowledge.module';

@ApiTags('resource files')
@ApiBearerAuth()
@Controller('resources/:resource_id/files')
class FilesController {
  constructor(private readonly files: FileService) {}
  @ResponseContract(Read.ResourceFileRead.array(), 200)
  @Get() @Public(true)
  list(@Param('resource_id', idPipe) id: number, @CurrentUser() user?: Actor) { return this.files.list(id, user); }
  @ResponseContract(Read.ResourceFileRead, 201)
  @Post() @Roles('lecturer', 'admin') @RateLimit('upload') @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  upload(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Req() request: Request) { return this.files.upload(user, id, request); }
  @Get(':file_id/download')
  @ApiResponse({ status: 200, description: 'Authorized explicit download; records one immutable download event before transfer.', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } }, headers: { 'Content-Disposition': { schema: { type: 'string' } } } })
  download(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Param('file_id', idPipe) file: number, @Res() response: Response) { return this.files.transfer(user, id, file, false, response); }
  @Get(':file_id/preview')
  @ApiResponse({ status: 200, description: 'Authenticated inline PDF; no download or view event.', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } }, headers: { 'Content-Disposition': { schema: { type: 'string' } } } })
  preview(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Param('file_id', idPipe) file: number, @Res() response: Response) { return this.files.transfer(user, id, file, true, response); }
  @Delete(':file_id') @Roles('lecturer', 'admin') @HttpCode(204)
  remove(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Param('file_id', idPipe) file: number) { return this.files.remove(user, id, file); }
}
@Module({ imports: [ResourcesModule,KnowledgeModule], controllers: [FilesController], providers: [FileService], exports: [FileService] })
export class FilesModule {}
