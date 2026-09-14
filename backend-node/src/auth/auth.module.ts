import { Module } from '@nestjs/common';
import { AccountController } from '../accounts/account.controller';
import { AccountService } from '../accounts/account.service';
import { RecoveryController } from '../accounts/recovery.controller';
import { EmailService } from '../accounts/email.service';
import { AuthenticationController } from './auth.controller';
import { AuthenticationService } from './auth.service';
import { IdentityRepository } from './identity.repository';
import { SessionService } from './session.service';
import { GoogleController } from './google.controller';
import { GoogleIdentityService } from './google.service';
import { GoogleProvider } from './google.provider';

@Module({ controllers: [AuthenticationController, AccountController, RecoveryController, GoogleController],
  providers: [AuthenticationService, IdentityRepository, SessionService, AccountService, EmailService, GoogleIdentityService, GoogleProvider],
  exports: [SessionService, AccountService, IdentityRepository] })
export class AuthenticationModule {}
