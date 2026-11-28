import { Injectable, Logger } from '@nestjs/common';
import Decimal from 'decimal.js';
import {
  CalculationRequest,
  CalculationResult,
  CalculatedItemOutput,
  CalculatedDeductionLine,
  DeductionEntryCategory,
  DeductionBaseSource,
  DeductionCalcMethod,
} from '@epc-billflow/shared';

// Configure Decimal globally for deterministic financial calculation
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -12,
  toExpPos: 28,
});

@Injectable()
export class CalculationsService {
  private readonly logger = new Logger(CalculationsService.name);

  /**
   * Evaluates a single measurement row:
   * Qty_m = sign_m * (numberUnits * (length || 1) * (width || 1) * (heightOrDepth || 1))
   * where sign_m in {+1, -1}
   */
  calculateMeasurementQuantity(params: {
    sign: number;
    numberUnits?: number | null;
    length?: number | null;
    width?: number | null;
    heightOrDepth?: number | null;
  }): Decimal {
    const sign = new Decimal(params.sign === -1 ? -1 : 1);
    const numUnits = new Decimal(params.numberUnits ?? 1);
    const l = params.length !== null && params.length !== undefined ? new Decimal(params.length) : new Decimal(1);
    const w = params.width !== null && params.width !== undefined ? new Decimal(params.width) : new Decimal(1);
    const h = params.heightOrDepth !== null && params.heightOrDepth !== undefined ? new Decimal(params.heightOrDepth) : new Decimal(1);

    return sign.mul(numUnits).mul(l).mul(w).mul(h);
  }

  /**
   * Executes the complete deterministic 8-stage Indian Government EPC Calculation Pipeline
   * per SRS v2.0 Section 4.1.
   */
  calculateBill(request: CalculationRequest): CalculationResult {
    // ------------------------------------------------------------------------
    // STAGE 1 & 2: Item Quantities, Part-Rate Certification & Current Amounts
    // Amt_i = round(sum(Qty_{m,i}) * Rate_i * (PartRate%_i / 100), 2)
    // ------------------------------------------------------------------------
    let totalItemsCurrentAmount = new Decimal(0);
    const calculatedItems: CalculatedItemOutput[] = [];

    for (const item of request.items) {
      const contractRate = new Decimal(item.contractRate);
      const partRatePct = new Decimal(item.partRatePct ?? 100);
      const certifiedRate = contractRate.mul(partRatePct.div(100));

      const currentQty = new Decimal(item.measurementsTotalQty);
      const previousQty = new Decimal(item.previousCumulativeQty ?? 0);
      const cumulativeQty = previousQty.plus(currentQty);

      // Current certified amount for this bill item, rounded to 2 decimal places (paise)
      const currentAmount = currentQty.mul(certifiedRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      totalItemsCurrentAmount = totalItemsCurrentAmount.plus(currentAmount);

      calculatedItems.push({
        boqItemId: item.id,
        itemNo: item.itemNo,
        unit: item.unit,
        contractRate: contractRate.toFixed(4),
        partRatePct: partRatePct.toFixed(4),
        certifiedRate: certifiedRate.toFixed(4),
        currentQty: currentQty.toFixed(4),
        previousQty: previousQty.toFixed(4),
        cumulativeQty: cumulativeQty.toFixed(4),
        currentAmount: currentAmount.toFixed(2),
      });
    }

    // ------------------------------------------------------------------------
    // STAGE 3: Work Value (Pre-GST)
    // W_curr = sum(Amt_i) + Approved Extra Items +/- Pre-Tax Adjustments
    // ------------------------------------------------------------------------
    const extraItems = new Decimal(request.approvedExtraItemsAmount ?? 0);
    const preTaxAdjustments = new Decimal(request.preTaxAdjustmentsAmount ?? 0);
    const workValuePreGst = totalItemsCurrentAmount
      .plus(extraItems)
      .plus(preTaxAdjustments)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    // ------------------------------------------------------------------------
    // STAGE 4 & 5: Output GST Addition & Gross Bill Amount
    // GST = W_curr * r_gst (from ADDITION rule or standard contract rate)
    // G_post = W_curr + GST
    // ------------------------------------------------------------------------
    // Sort deduction rules strictly by execution_order
    const sortedRules = [...request.deductionRules].sort(
      (a, b) => a.executionOrder - b.executionOrder
    );

    const gstRule = sortedRules.find(
      (r) =>
        r.entryCategory === DeductionEntryCategory.ADDITION &&
        (r.ruleCode.toUpperCase().includes('GST') || r.label.toUpperCase().includes('GST'))
    );

    const gstRatePct = gstRule ? new Decimal(gstRule.rateOrAmount) : new Decimal(12.0);
    const outputGstAmount = workValuePreGst
      .mul(gstRatePct.div(100))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const grossBillAmount = workValuePreGst
      .plus(outputGstAmount)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    // ------------------------------------------------------------------------
    // Helper to evaluate base amount according to rule's base_source
    // ------------------------------------------------------------------------
    const resolveBaseAmount = (baseSource: DeductionBaseSource): Decimal => {
      switch (baseSource) {
        case DeductionBaseSource.WORK_VALUE:
        case DeductionBaseSource.PRE_GST_GROSS:
          return workValuePreGst;
        case DeductionBaseSource.POST_GST_GROSS:
          return grossBillAmount;
        case DeductionBaseSource.FIXED:
        default:
          return new Decimal(0);
      }
    };

    // ------------------------------------------------------------------------
    // STAGE 6: Statutory Tax Deductions (Section 194C, GST-TDS Sec 51, Labour Cess)
    // ------------------------------------------------------------------------
    const stage6Deductions: CalculatedDeductionLine[] = [];
    let totalStage6Deductions = new Decimal(0);

    const statutoryRules = sortedRules.filter(
      (r) => r.isActive && r.entryCategory === DeductionEntryCategory.DEDUCTION
    );

    for (const rule of statutoryRules) {
      const base = resolveBaseAmount(rule.baseSource);
      let calculated: Decimal;

      if (rule.calcMethod === DeductionCalcMethod.PERCENTAGE) {
        calculated = base.mul(new Decimal(rule.rateOrAmount).div(100));
      } else {
        calculated = new Decimal(rule.rateOrAmount);
      }

      calculated = calculated.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      let applied = calculated;
      let isCapped = false;

      // Handle optional max cap
      if (rule.maxCapAmount !== null && rule.maxCapAmount !== undefined) {
        const cap = new Decimal(rule.maxCapAmount);
        const prev = new Decimal(rule.cumulativePreviousDeduction ?? 0);
        const remainingCap = cap.minus(prev);
        if (remainingCap.isNegative()) {
          applied = new Decimal(0);
          isCapped = true;
        } else if (applied.gt(remainingCap)) {
          applied = remainingCap;
          isCapped = true;
        }
      }

      totalStage6Deductions = totalStage6Deductions.plus(applied);

      stage6Deductions.push({
        ruleCode: rule.ruleCode,
        label: rule.label,
        category: rule.entryCategory,
        baseSource: rule.baseSource,
        baseAmount: base.toFixed(2),
        rateOrAmount: new Decimal(rule.rateOrAmount).toFixed(4),
        calculatedAmount: calculated.toFixed(2),
        appliedAmount: applied.toFixed(2),
        capped: isCapped,
        capAmount: rule.maxCapAmount !== undefined && rule.maxCapAmount !== null ? new Decimal(rule.maxCapAmount).toFixed(2) : null,
      });
    }

    // ------------------------------------------------------------------------
    // STAGE 7: Retentions & Recoveries (Security Deposit, Advance, Penalties)
    // ------------------------------------------------------------------------
    const stage7Recoveries: CalculatedDeductionLine[] = [];
    let totalStage7Recoveries = new Decimal(0);

    const recoveryRules = sortedRules.filter(
      (r) => r.isActive && r.entryCategory === DeductionEntryCategory.RECOVERY
    );

    for (const rule of recoveryRules) {
      const base = resolveBaseAmount(rule.baseSource);
      let calculated: Decimal;

      if (rule.calcMethod === DeductionCalcMethod.PERCENTAGE) {
        calculated = base.mul(new Decimal(rule.rateOrAmount).div(100));
      } else {
        calculated = new Decimal(rule.rateOrAmount);
      }

      calculated = calculated.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      let applied = calculated;
      let isCapped = false;

      if (rule.maxCapAmount !== null && rule.maxCapAmount !== undefined) {
        const cap = new Decimal(rule.maxCapAmount);
        const prev = new Decimal(rule.cumulativePreviousDeduction ?? 0);
        const remainingCap = Decimal.max(0, cap.minus(prev));
        if (applied.gt(remainingCap)) {
          applied = remainingCap;
          isCapped = true;
        }
      }

      totalStage7Recoveries = totalStage7Recoveries.plus(applied);

      stage7Recoveries.push({
        ruleCode: rule.ruleCode,
        label: rule.label,
        category: rule.entryCategory,
        baseSource: rule.baseSource,
        baseAmount: base.toFixed(2),
        rateOrAmount: new Decimal(rule.rateOrAmount).toFixed(4),
        calculatedAmount: calculated.toFixed(2),
        appliedAmount: applied.toFixed(2),
        capped: isCapped,
        capAmount: rule.maxCapAmount !== undefined && rule.maxCapAmount !== null ? new Decimal(rule.maxCapAmount).toFixed(2) : null,
      });
    }

    // ------------------------------------------------------------------------
    // STAGE 8: Net Payable Amount
    // Net Payable = G_post - sum(Stage 6 Deductions) - sum(Stage 7 Recoveries)
    // ------------------------------------------------------------------------
    const totalDeductions = totalStage6Deductions
      .plus(totalStage7Recoveries)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const netPayableAmount = grossBillAmount
      .minus(totalDeductions)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    this.logger.log(
      `Calculated bill: Pre-GST=${workValuePreGst.toFixed(2)}, GST=${outputGstAmount.toFixed(2)}, Gross=${grossBillAmount.toFixed(2)}, Deductions=${totalDeductions.toFixed(2)}, NetPayable=${netPayableAmount.toFixed(2)}`
    );

    return {
      items: calculatedItems,
      workValuePreGst: workValuePreGst.toFixed(2),
      outputGstAmount: outputGstAmount.toFixed(2),
      gstPercentage: gstRatePct.toFixed(2),
      grossBillAmount: grossBillAmount.toFixed(2),
      stage6StatutoryDeductions: stage6Deductions,
      totalStage6Deductions: totalStage6Deductions.toFixed(2),
      stage7Recoveries: stage7Recoveries,
      totalStage7Recoveries: totalStage7Recoveries.toFixed(2),
      totalDeductions: totalDeductions.toFixed(2),
      netPayableAmount: netPayableAmount.toFixed(2),
    };
  }
}
