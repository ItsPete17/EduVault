import { Controller, Get, Module } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigurationModule } from './config/settings';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { StorageModule } from './storage/storage.module';
import { AuthenticationGuard, Public } from './auth/auth.guard';
import { AuthenticationModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { AdministrationModule } from './admin/admin.module';
import { ResourcesModule } from './resources/resources.module';
import { HistoriesModule } from './histories/histories.module';
import { FilesModule } from './files/files.module';
import { CoursesModule } from './courses/courses.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MediaModule } from './media/media.module';
import { LimiterModule, RateLimitGuard } from './common/rate-limit';
import { AssistantModule } from './assistant/assistant.module';
import { SafeExceptionFilter } from './common/http';

@Controller()
@Public()
class RootController {
  @Get('/') @ApiExcludeEndpoint() root() { return { message: 'EduVault API', docs: '/docs' }; }
}

@Module({
  imports: [ConfigurationModule, DatabaseModule, StorageModule, HealthModule, AuthenticationModule, CatalogModule, AdministrationModule, ResourcesModule, HistoriesModule, FilesModule, CoursesModule, NotificationsModule, MediaModule, LimiterModule, AssistantModule],
  controllers: [RootController],
  providers: [{ provide: APP_GUARD, useClass: AuthenticationGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard }, { provide: APP_FILTER, useClass: SafeExceptionFilter }],
})
export class AppModule {}
