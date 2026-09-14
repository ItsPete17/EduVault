import { ResponseContract } from '../common/response-contract';
import * as Extra from '../contracts/supplemental-models';
import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { z } from 'zod';
import { Configuration } from '../config/settings';
import { ApiError } from '../common/errors';
import { RateLimit } from '../common/rate-limit';
import { BodyContract, SchemaPipe, QueryContract } from '../common/validation';
import { AuthRequest, Public } from './auth.guard';
import { GoogleIdentityService, googleStart, oauthCookie } from './google.service';
import { SessionService } from './session.service';

const callbackQuery = z.object({ state: z.string().max(200).default(''),code: z.string().max(4096).default(''),error: z.string().max(200).optional() });
@Controller('auth/google') @ApiTags('Google identity')
export class GoogleController {
  constructor(private readonly google: GoogleIdentityService,private readonly configuration: Configuration,private readonly sessions: SessionService) {}
  @ResponseContract(Extra.GoogleConfig, 200)
  @Get('config') @Public() config() { return { enabled: this.google.configured }; }
  @ResponseContract(Extra.GoogleStart, 200)
  @Post('start') @HttpCode(200) @Public(true) @RateLimit('account') @BodyContract(googleStart)
  async start(@Body(new SchemaPipe(googleStart)) data: z.infer<typeof googleStart>,@Req() request: AuthRequest,@Res({ passthrough: true }) response: Response) {
    this.sessions.trustedOrigin(request);
    const result = await this.google.start(data,request.actor,request.sessionId);
    response.cookie(oauthCookie,result.context,{ maxAge: 600000,httpOnly: true,secure: this.configuration.secureCookies,sameSite: 'lax',path: this.configuration.value.apiV1Prefix+'/auth/google' });
    return { authorization_url: result.url };
  }
  @Get('callback') @Public() @RateLimit('account')
  @HttpCode(303) @ApiResponse({ status: 303, description: 'Redirect to the configured frontend with a fixed safe outcome label, never credentials.', headers: { Location: { schema: { type: 'string' } } } })
  async callback(@QueryContract(callbackQuery) query: z.infer<typeof callbackQuery>,@Req() request: AuthRequest,@Res() response: Response) {
    let result = 'failed';
    let completed: Awaited<ReturnType<GoogleIdentityService['callback']>> | undefined;
    if (!query.error && query.state && query.code) {
      try { completed = await this.google.callback(query.state,query.code,request.cookies[oauthCookie],request.get('User-Agent') ?? ''); result = completed.result; }
      catch (error) { if (!(error instanceof ApiError)) throw error; result = error.getStatus() === 409 ? 'existing_account' : 'failed'; }
    }
    response.clearCookie(oauthCookie,{ httpOnly: true,secure: this.configuration.secureCookies,sameSite: 'lax',path: this.configuration.value.apiV1Prefix+'/auth/google' });
    response.set('Cache-Control','no-store');
    if (completed?.issued) this.sessions.setCookie(response,completed.issued.raw,completed.issued.session);
    // Only fixed safe result labels, never tokens, codes, or return URLs.
    response.redirect(303,this.configuration.value.frontendUrl+'/auth/callback?result='+result);
  }
}
