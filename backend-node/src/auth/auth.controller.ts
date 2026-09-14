import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Get, HttpCode, Post, Req, Res, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { BodyContract, SchemaPipe } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { Actor, CurrentUser, Public } from './auth.guard';
import { AuthenticationService } from './auth.service';
import { login, Login, registration, Registration } from './auth.schemas';
import { safeUser } from './identity.repository';
import { SessionService } from './session.service';
import { LoginFormInterceptor } from './login-form.interceptor';

@ApiTags('Authentication')
@Controller('auth')
export class AuthenticationController {
  constructor(private readonly authentication: AuthenticationService, private readonly sessions: SessionService) {}
  @ResponseContract(Read.UserRead, 201)
  @Post('register') @Public() @RateLimit('auth') @BodyContract(registration)
  register(@Body(new SchemaPipe(registration)) data: Registration) { return this.authentication.register(data); }
  @ResponseContract(Read.TokenResponse, 200)
  @Post('login') @HttpCode(200) @Public() @RateLimit('auth') @ApiConsumes('application/x-www-form-urlencoded','multipart/form-data') @BodyContract(login)
  @UseInterceptors(LoginFormInterceptor)
  async login(@Body(new SchemaPipe(login)) data: Login, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (request.get('Origin')) this.sessions.trustedOrigin(request);
    const result = await this.authentication.login(data, request.get('User-Agent') ?? '');
    this.sessions.setCookie(response, result.raw, result.session);
    return result.token;
  }
  @ResponseContract(Read.UserRead, 200)
  @Get('me')
  me(@CurrentUser() user: Actor) { return safeUser(user); }
}
