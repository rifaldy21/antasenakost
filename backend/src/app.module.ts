import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApprovalsModule } from './approvals/approvals.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { validateEnv } from './config/env';
import { FilesModule } from './files/files.module';
import { HealthController } from './health/health.controller';
import { MailModule } from './mail/mail.service';
import { PrismaModule } from './prisma/prisma.module';
import { PropertiesModule } from './properties/properties.controller';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    PrismaModule,
    AuditModule,
    MailModule,
    AuthModule,
    ApprovalsModule,
    UsersModule,
    PropertiesModule,
    FilesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
