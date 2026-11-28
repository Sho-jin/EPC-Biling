import { Controller, Post, Body } from '@nestjs/common';
import { CalculationsService } from './calculations.service';
import { CalculationRequest, CalculationResult } from '@epc-billflow/shared';

@Controller('calculations')
export class CalculationsController {
  constructor(private readonly calculationsService: CalculationsService) {}

  @Post('preview')
  calculatePreview(@Body() request: CalculationRequest): CalculationResult {
    return this.calculationsService.calculateBill(request);
  }
}
