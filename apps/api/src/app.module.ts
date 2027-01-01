import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { BoqModule } from './modules/boq/boq.module';
import { CalculationsModule } from './modules/calculations/calculations.module';
import { BillsModule } from './modules/bills/bills.module';
import { MeasurementsModule } from './modules/measurements/measurements.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { RevisionsModule } from './modules/revisions/revisions.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { ReportsModule } from './modules/reports/reports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    DatabaseModule, AuthModule, ProjectsModule, BoqModule, CalculationsModule,
    BillsModule, MeasurementsModule, DocumentsModule, RevisionsModule,
    ApprovalsModule, ReportsModule, NotificationsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
