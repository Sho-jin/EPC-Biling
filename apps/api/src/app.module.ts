import { Module } from '@nestjs/common';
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

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    ProjectsModule,
    BoqModule,
    CalculationsModule,
    BillsModule,
    MeasurementsModule,
    DocumentsModule,
    RevisionsModule,
    ApprovalsModule,
  ],
})
export class AppModule {}
