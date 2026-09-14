import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Get, HttpCode, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Actor, CurrentUser, Roles } from '../auth/auth.guard';
import { AuthenticationModule } from '../auth/auth.module';
import { BodyContract, idPipe, SchemaPipe, QueryContract } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { adminQuery, AdminQuery, adminUpdate, AdminUpdate, lecturerInput, LecturerInput, lecturerQuery, LecturerQuery, lecturerReview, LecturerReview } from './admin.schemas';
import { AdminService } from './admin.service';
import { LecturerRequestService } from './lecturer-request.service';

@Roles('admin')
@ApiTags('Account administration')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminService) {}
  @ResponseContract(Read.AdminUserPage, 200)
  @Get() list(@QueryContract(adminQuery) query: AdminQuery) { return this.users.list(query); }
  @ResponseContract(Read.AdminUserRead, 200)
  @Get(':user_id') get(@Param('user_id', idPipe) id: number) { return this.users.get(id); }
  @ResponseContract(Read.AdminUserRead, 200)
  @Patch(':user_id') @BodyContract(adminUpdate)
  update(@CurrentUser() actor: Actor, @Param('user_id', idPipe) id: number, @Body(new SchemaPipe(adminUpdate)) data: AdminUpdate) { return this.users.update(actor, id, data); }
  @ResponseContract(Extra.AccountSecurity, 200)
  @Get(':user_id/security') security(@Param('user_id', idPipe) id: number) { return this.users.security(id); }
  @Post(':user_id/revoke-sessions') @HttpCode(204)
  revoke(@Param('user_id', idPipe) id: number) { return this.users.revoke(id); }
  @ResponseContract(Extra.Message, 200)
  @Post(':user_id/send-password-reset') @HttpCode(200) @RateLimit('account')
  reset(@Param('user_id', idPipe) id: number) { return this.users.reset(id); }
}
@ApiTags('Lecturer access requests')
@Controller('account/lecturer-requests')
export class PersonalLecturerRequestsController {
  constructor(private readonly requests: LecturerRequestService) {}
  @ResponseContract(Read.Page_LecturerRequestRead_, 200)
  @Get() list(@CurrentUser() user: Actor, @QueryContract(lecturerQuery) query: LecturerQuery) { return this.requests.list(user, query); }
  @ResponseContract(Read.LecturerRequestRead, 201)
  @Post() @RateLimit('account') @BodyContract(lecturerInput)
  submit(@CurrentUser() user: Actor, @Body(new SchemaPipe(lecturerInput)) data: LecturerInput) { return this.requests.submit(user, data); }
  @Post(':request_id/cancel') @HttpCode(204)
  cancel(@CurrentUser() user: Actor, @Param('request_id', idPipe) id: number) { return this.requests.cancel(user, id); }
}
@Roles('admin')
@ApiTags('Lecturer access administration')
@Controller('admin/lecturer-requests')
export class AdminLecturerRequestsController {
  constructor(private readonly requests: LecturerRequestService) {}
  @ResponseContract(Read.Page_LecturerRequestRead_, 200)
  @Get() list(@CurrentUser() user: Actor, @QueryContract(lecturerQuery) query: LecturerQuery) { return this.requests.list(user, query, true); }
  @ResponseContract(Read.LecturerRequestRead, 200)
  @Post(':request_id/review') @HttpCode(200) @BodyContract(lecturerReview)
  review(@CurrentUser() user: Actor, @Param('request_id', idPipe) id: number, @Body(new SchemaPipe(lecturerReview)) data: LecturerReview) { return this.requests.review(user, id, data); }
}
@Module({ imports: [AuthenticationModule], controllers: [AdminUsersController, PersonalLecturerRequestsController, AdminLecturerRequestsController],
  providers: [AdminService, LecturerRequestService] })
export class AdministrationModule {}
