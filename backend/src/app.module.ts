import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ApprovalsModule } from './approvals/approvals.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { ContractsModule } from './contracts/contracts.module';
import { InspectionsModule } from './inspections/inspections.module';
import { validateEnv } from './config/env';
import { FilesModule } from './files/files.module';
import { HealthController } from './health/health.controller';
import { MailModule } from './mail/mail.service';
import { NotificationsModule } from './notifications/notifications.module';
import { PdfModule } from './pdf/pdf.service';
import { PortalModule } from './portal/portal.module';
import { PrismaModule } from './prisma/prisma.module';
import { PropertiesModule } from './properties/properties.module';
import { PublicModule } from './public/public.module';
import { ReportsModule } from './reports/reports.module';
import { RoomsModule } from './rooms/rooms.module';
import { TenantsModule } from './tenants/tenants.module';
import { TicketsModule } from './tickets/tickets.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuditModule,
    MailModule,
    NotificationsModule,
    AuthModule,
    ApprovalsModule,
    UsersModule,
    PropertiesModule,
    RoomsModule,
    FilesModule,
    PdfModule,
    TenantsModule,
    ContractsModule,
    BillingModule,
    InspectionsModule,
    ReportsModule,
    TicketsModule,
    PortalModule,
    PublicModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
