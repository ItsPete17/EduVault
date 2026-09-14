import { Injectable, Module } from '@nestjs/common';
import { Configuration, ConfigurationModule } from '../config/settings';
import { Database, DatabaseModule, Prisma } from '../database/database.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CatalogService } from '../catalog/catalog.service';
import { categoryCreate, subjectCreate } from '../catalog/catalog.schemas';
import { ResourcesModule } from '../resources/resources.module';
import { ReviewService } from '../reviews/review.service';
import { registration, Registration, email } from '../auth/auth.schemas';
import { hashPassword } from '../auth/security';
import { ApiError } from '../common/errors';

@Injectable()
export class MaintenanceService {
  constructor(private readonly database: Database,private readonly configuration: Configuration,
    private readonly catalog: CatalogService,private readonly reviews: ReviewService) {}
  // CLI-only: never included in HTTP controllers or public registration.
  async createAccount(role: 'admin'|'lecturer', input: Registration) {
    const data = registration.parse(input);
    const hashed = await hashPassword(data.password);
    try {
      const row = await this.database.users.create({ data: { full_name: data.full_name,email: data.email,hashed_password: hashed,role,is_active: true,email_verified_at: new Date() } });
      return { id: row.id,role: row.role };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ApiError(409,'An account with this email already exists');
      throw error;
    }
  }
  async seedCatalog() {
    let categories = 0, subjects = 0;
    const categoryRows = [['Lecture Notes','Structured notes and course handouts.'],['Slides','Presentation materials used in lectures.'],
      ['Assignments','Exercises and coursework briefs.'],['References','Recommended supplementary reading.'],['Lab Materials','Practical guides and laboratory exercises.']] as const;
    const subjectRows = [['Database Systems','DBS301'],['Software Engineering','SWE401'],['Web Development','WEB301'],['Artificial Intelligence','AI401'],['Computer Networks','NET301']] as const;
    for (const [name,description] of categoryRows) {
      const present = await this.database.$queryRaw<{ id: number }[]>`SELECT id FROM categories WHERE lower(name)=${name.toLowerCase()}`;
      if (!present.length) { await this.catalog.createCategory(categoryCreate.parse({ name,description })); categories++; }
    }
    for (const [name,code] of subjectRows) {
      const present = await this.database.$queryRaw<{ id: number }[]>`SELECT id FROM subjects WHERE upper(code)=${code}`;
      if (!present.length) { await this.catalog.createSubject(subjectCreate.parse({ name,code })); subjects++; }
    }
    return { categories,subjects };
  }
  async purgeIdentity(apply = false, retentionDays = 7) {
    if (!Number.isSafeInteger(retentionDays) || retentionDays < 7 || retentionDays > 36500) throw new ApiError(422,'Retain expired identity state for at least seven days');
    const cutoff = new Date(Date.now()-retentionDays*86400000);
    return this.database.$transaction(async tx => {
      const counts = { account_tokens: await tx.account_tokens.count({ where: { expires_at: { lt: cutoff } } }),
        oauth_attempts: await tx.oauth_attempts.count({ where: { expires_at: { lt: cutoff } } }),
        user_sessions: await tx.user_sessions.count({ where: { expires_at: { lt: cutoff } } }) };
      if (apply) {
        await tx.account_tokens.deleteMany({ where: { expires_at: { lt: cutoff } } });
        await tx.oauth_attempts.deleteMany({ where: { expires_at: { lt: cutoff } } });
        await tx.user_sessions.deleteMany({ where: { expires_at: { lt: cutoff } } });
      }
      return counts;
    });
  }
  async approveDevelopment(resourceId: number, adminEmail: string) {
    if (this.configuration.value.appEnv !== 'development') throw new ApiError(403,'This command is available only when APP_ENV=development');
    if (!Number.isSafeInteger(resourceId) || resourceId < 1 || resourceId > 2147483647) throw new ApiError(422,'Resource ID must be positive');
    const admin = await this.database.users.findUnique({ where: { email: email.parse(adminEmail.trim()) } });
    if (!admin?.is_active || admin.role !== 'admin') throw new ApiError(403,'An active administrator with that email was not found');
    await this.reviews.review(admin,resourceId,'approved',undefined);
    return { approved_resource_id: resourceId };
  }
}
@Module({ imports: [ConfigurationModule,DatabaseModule,CatalogModule,ResourcesModule],providers: [MaintenanceService],exports: [MaintenanceService] })
export class MaintenanceModule {}
