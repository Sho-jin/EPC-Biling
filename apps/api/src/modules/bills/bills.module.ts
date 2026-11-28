import { Module } from '@nestjs/common';
import { BillSequencesService } from './bill-sequences.service';
import { BillsService } from './bills.service';
import { BillsController } from './bills.controller';
import { CalculationsModule } from '../calculations/calculations.module';

@Module({
  imports: [CalculationsModule],
  controllers: [BillsController],
  providers: [BillSequencesService, BillsService],
  exports: [BillSequencesService, BillsService],
})
export class BillsModule {}
