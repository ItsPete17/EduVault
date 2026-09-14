import { ResponseContract } from '../common/response-contract';
import * as Extra from '../contracts/supplemental-models';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { z } from 'zod';
import { Actor, AuthRequest, CurrentUser } from '../auth/auth.guard';
import { passwordInput, profileInput, reauthenticateInput } from '../auth/auth.schemas';
import { SessionService } from '../auth/session.service';
import { BodyContract, SchemaPipe } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { AccountService } from './account.service';

@ApiTags('Account identity and security')
@Controller('account')
export class AccountController {
  constructor(private readonly accounts: AccountService, private readonly sessions: SessionService) {}
  @ResponseContract(Extra.AccountProfile, 200)
  @Get()
  profile(@CurrentUser() user: Actor) { return this.accounts.profile(user); }
  @ResponseContract(Extra.AccountProfile, 200)
  @Patch() @BodyContract(profileInput)
  update(@CurrentUser() user: Actor, @Body(new SchemaPipe(profileInput)) data: z.infer<typeof profileInput>) { return this.accounts.updateProfile(user, data.full_name); }
  @Post('password') @HttpCode(204) @RateLimit('account') @BodyContract(passwordInput)
  password(@CurrentUser() user: Actor, @Req() request: AuthRequest, @Body(new SchemaPipe(passwordInput)) data: z.infer<typeof passwordInput>) { return this.accounts.changePassword(user, request.sessionId!, data.current_password, data.new_password); }
  @ResponseContract(Extra.AccountSession.array(), 200)
  @Get('sessions')
  listSessions(@CurrentUser() user: Actor, @Req() request: AuthRequest) { return this.sessions.list(user, request.sessionId!); }
  @Delete('sessions/:session_id') @HttpCode(204)
  async revoke(@CurrentUser() user: Actor, @Req() request: AuthRequest, @Param('session_id') sid: string, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(user, request.sessionId!, { target: sid });
    if (sid === request.sessionId) this.sessions.clearCookie(response);
  }
  @Post('sessions/revoke-others') @HttpCode(204)
  others(@CurrentUser() user: Actor, @Req() request: AuthRequest) { return this.sessions.revoke(user, request.sessionId!, { others: true }); }
  @Post('sessions/revoke-all') @HttpCode(204)
  async all(@CurrentUser() user: Actor, @Req() request: AuthRequest, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(user, request.sessionId!);
    this.sessions.clearCookie(response);
  }
  @Post('google/disconnect') @HttpCode(204) @RateLimit('account') @BodyContract(reauthenticateInput)
  disconnect(@CurrentUser() user: Actor, @Req() request: AuthRequest, @Body(new SchemaPipe(reauthenticateInput)) data: z.infer<typeof reauthenticateInput>) { return this.accounts.disconnect(user, request.sessionId!, data.current_password); }
}
