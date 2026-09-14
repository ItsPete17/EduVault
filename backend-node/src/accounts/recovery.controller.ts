import { ResponseContract } from '../common/response-contract';
import * as Extra from '../contracts/supplemental-models';
import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { z } from 'zod';
import { Public } from '../auth/auth.guard';
import { emailInput, resetInput, tokenInput } from '../auth/auth.schemas';
import { refreshCookie, SessionService } from '../auth/session.service';
import { BodyContract, SchemaPipe } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { AccountService, neutralMail } from './account.service';

@Public()
@ApiTags('Account recovery')
@Controller('auth')
export class RecoveryController {
  constructor(private readonly accounts: AccountService, private readonly sessions: SessionService) {}
  @ResponseContract(Extra.Message, 200)
  @Post('verification/resend') @HttpCode(200) @RateLimit('account') @BodyContract(emailInput)
  async resend(@Body(new SchemaPipe(emailInput)) data: z.infer<typeof emailInput>) { await this.accounts.sendToken(data.email, 'verify_email'); return neutralMail; }
  @ResponseContract(Extra.Message, 200)
  @Post('verify-email') @HttpCode(200) @RateLimit('account') @BodyContract(tokenInput)
  async verify(@Body(new SchemaPipe(tokenInput)) data: z.infer<typeof tokenInput>) { await this.accounts.consume(data.token, 'verify_email'); return { message: 'Email verified. You can now sign in.' }; }
  @ResponseContract(Extra.Message, 200)
  @Post('forgot-password') @HttpCode(200) @RateLimit('account') @BodyContract(emailInput)
  async forgot(@Body(new SchemaPipe(emailInput)) data: z.infer<typeof emailInput>) { await this.accounts.sendToken(data.email, 'reset_password'); return neutralMail; }
  @ResponseContract(Extra.Message, 200)
  @Post('reset-password') @HttpCode(200) @RateLimit('account') @BodyContract(resetInput)
  async reset(@Body(new SchemaPipe(resetInput)) data: z.infer<typeof resetInput>, @Res({ passthrough: true }) response: Response) {
    await this.accounts.consume(data.token, 'reset_password', data.new_password);
    this.sessions.clearCookie(response);
    return { message: 'Password reset. Sign in again on each device.' };
  }
  @ResponseContract(Extra.TokenResponse, 200)
  @Post('refresh') @HttpCode(200) @RateLimit('account')
  @ApiCookieAuth('eduvault_refresh')
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.sessions.trustedOrigin(request);
    const result = await this.sessions.refresh((request.cookies as Record<string, unknown>)[refreshCookie]);
    this.sessions.setCookie(response, result.raw, result.session);
    return result.token;
  }
  @Post('logout') @HttpCode(204)
  @ApiCookieAuth('eduvault_refresh')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.sessions.trustedOrigin(request);
    await this.sessions.logout((request.cookies as Record<string, unknown>)[refreshCookie]);
    this.sessions.clearCookie(response);
  }
}
