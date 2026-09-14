import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Actor, CurrentUser, Public, Roles } from '../auth/auth.guard';
import { Configuration } from '../config/settings';
import { BodyContract, idPipe, SchemaPipe, QueryContract } from '../common/validation';
import { ReviewService } from '../reviews/review.service';
import { accessibleRead, ResourceRepository } from './resource.repository';
import { ResourceService } from './resource.service';
import { managedResourceQuery, ownedResourceQuery, publicResourceQuery, resourceCreate, ResourceCreate, ResourceQuery, resourceUpdate, ResourceUpdate, reviewInput, reviewQueueQuery } from './resource.schemas';

@ApiTags('Resources')
@Controller('resources')
export class ResourcesController {
  constructor(private readonly resources: ResourceService, private readonly repository: ResourceRepository,
    private readonly reviews: ReviewService, private readonly configuration: Configuration) {}
  @ResponseContract(Read.ResourceFilePolicy, 200)
  @Get('file-policy') @Public()
  filePolicy() { const size = this.configuration.value.maxUploadSizeMb; return { allowed_extensions: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'zip', 'mp4'], max_upload_size_bytes: size * 1048576, max_upload_size_mb: size }; }
  @ResponseContract(Read.ResourcePage, 200)
  @Get('mine') @Roles('lecturer')
  mine(@CurrentUser() user: Actor, @QueryContract(ownedResourceQuery) query: ResourceQuery) { return this.repository.list(query, user, 'mine'); }
  @ResponseContract(Read.ResourcePage, 200)
  @Get('manage') @Roles('admin')
  manage(@CurrentUser() user: Actor, @QueryContract(managedResourceQuery) query: ResourceQuery) { return this.repository.list(query, user, 'manage'); }
  @ResponseContract(Read.ReviewQueuePage, 200)
  @Get('review-queue') @Roles('admin')
  queue(@CurrentUser() user: Actor, @QueryContract(reviewQueueQuery) query: ResourceQuery) { return this.repository.list(query, user, 'review'); }
  @ResponseContract(Read.ResourceStatsRead, 200)
  @Get('stats') @Roles('lecturer', 'admin')
  stats(@CurrentUser() user: Actor) { return this.reviews.stats(user); }
  @ResponseContract(Read.ResourcePage, 200)
  @Get() @Public(true)
  list(@CurrentUser() user: Actor | undefined, @QueryContract(publicResourceQuery) query: ResourceQuery) { return this.repository.list(query, user, 'public'); }
  @ResponseContract(Read.ResourceRead, 201)
  @Post() @Roles('lecturer', 'admin') @BodyContract(resourceCreate)
  create(@CurrentUser() user: Actor, @Body(new SchemaPipe(resourceCreate)) data: ResourceCreate) { return this.resources.create(user, data); }
  @ResponseContract(Read.ResourceRead, 200)
  @Get(':resource_id') @Public(true)
  async get(@CurrentUser() user: Actor | undefined, @Param('resource_id', idPipe) id: number) { return accessibleRead(await this.repository.visible(id, user)); }
  @ResponseContract(Read.ResourceRead, 200)
  @Patch(':resource_id') @Roles('lecturer', 'admin') @BodyContract(resourceUpdate)
  update(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Body(new SchemaPipe(resourceUpdate)) data: ResourceUpdate) { return this.resources.update(user, id, data); }
  @Delete(':resource_id') @Roles('lecturer', 'admin') @HttpCode(204)
  archive(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number) { return this.resources.archive(user, id); }
  @ResponseContract(Read.ResourceReviewRead, 200)
  @Post(':resource_id/review') @Roles('admin') @HttpCode(200) @BodyContract(reviewInput)
  review(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number, @Body(new SchemaPipe(reviewInput)) data: z.infer<typeof reviewInput>) { return this.reviews.review(user, id, data.decision, data.reason); }
  @ResponseContract(Read.ResourceReviewRead.array(), 200)
  @Get(':resource_id/reviews') @Roles('lecturer', 'admin')
  history(@CurrentUser() user: Actor, @Param('resource_id', idPipe) id: number) { return this.reviews.history(user, id); }
}
@Module({ controllers: [ResourcesController], providers: [ResourceRepository, ResourceService, ReviewService], exports: [ResourceRepository, ResourceService, ReviewService] })
export class ResourcesModule {}
