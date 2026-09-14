import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../generated/prisma/client';
import { Configuration } from '../config/settings';

export { Prisma };
export type Transaction = Prisma.TransactionClient;

@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy {
  constructor(configuration: Configuration) {
    // Prisma's pg adapter serializes Date arguments as UTC wall times and its
    // timestamptz decoder assumes UTC results. Set this on every connection at
    // startup, not through a racy pool event or a global database setting.
    const url = new URL(configuration.value.databaseUrl);
    url.searchParams.set('options', `${url.searchParams.get('options') ?? ''} -c timezone=UTC`.trim());
    super({ adapter: new PrismaPg({ connectionString: url.toString(), max: 12, connectionTimeoutMillis: 5000 }) });
  }
  async onModuleDestroy(): Promise<void> { await this.$disconnect(); }
  // No eager $connect: liveness remains available during PostgreSQL outages.
}

@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
