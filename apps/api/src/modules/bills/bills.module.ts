import { Module } from '@nestjs/common';
import { BillSequencesService } from './bill-sequences.service';
import { BillsService } from './bills.service';
import { BillsController } from './bills.controller';
import { CalculationsModule } from '../calculations/calculations.module';
import { RevisionsModule } from '../revisions/revisions.module';

@Module({
  imports: [CalculationsModule, RevisionsModule],
  controllers: [BillsController],
  providers: [BillSequencesService, BillsService],
  exports: [BillSequencesService, BillsService],
})
export class BillsModule {}
