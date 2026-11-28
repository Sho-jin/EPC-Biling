import { CalculationsService } from './calculations.service';
import {
  CalculationRequest,
  DeductionEntryCategory,
  DeductionBaseSource,
  DeductionCalcMethod,
  MeasurementSign,
} from '@epc-billflow/shared';

describe('CalculationsService — Indian Government EPC Billing Engine', () => {
  let service: CalculationsService;

  beforeEach(() => {
    service = new CalculationsService();
  });

  describe('SRS Section 4.2: Worked RA Bill Reference Test Vector (₹10,00,000)', () => {
    it('should compute exact paise-level amounts matching the ₹10,00,000 RA bill specification (Net Payable = ₹10,20,000.00)', () => {
      const request: CalculationRequest = {
        billType: 'RA',
        items: [
          {
            itemNo: 'BOQ-01',
            unit: 'cum',
            contractRate: 1000.0,
            partRatePct: 100.0,
            measurementsTotalQty: 1000.0,
            previousCumulativeQty: 0.0,
          },
        ],
        deductionRules: [
          // Stage 4: Output Works Contract GST @ 12%
          {
            ruleCode: 'GST_OUTPUT_12',
            label: 'Output Works Contract GST @ 12%',
            entryCategory: DeductionEntryCategory.ADDITION,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 12.0,
            executionOrder: 1,
            isActive: true,
          },
          // Stage 6: Income Tax TDS (Section 194C) @ 2%
          {
            ruleCode: 'IT_TDS_194C',
            label: 'Income Tax TDS (Section 194C) @ 2%',
            entryCategory: DeductionEntryCategory.DEDUCTION,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 2.0,
            executionOrder: 2,
            isActive: true,
          },
          // Stage 6: GST-TDS (Section 51) @ 2%
          {
            ruleCode: 'GST_TDS_SEC51',
            label: 'GST-TDS (Section 51) @ 2%',
            entryCategory: DeductionEntryCategory.DEDUCTION,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 2.0,
            executionOrder: 3,
            isActive: true,
          },
          // Stage 6: BOCW Labour Cess @ 1%
          {
            ruleCode: 'BOCW_LABOUR_CESS',
            label: 'BOCW Labour Cess @ 1%',
            entryCategory: DeductionEntryCategory.DEDUCTION,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 1.0,
            executionOrder: 4,
            isActive: true,
          },
          // Stage 7: Security Deposit / Retention Money @ 5%
          {
            ruleCode: 'RETENTION_SD_5',
            label: 'Security Deposit / Retention Money @ 5%',
            entryCategory: DeductionEntryCategory.RECOVERY,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 5.0,
            executionOrder: 5,
            isActive: true,
          },
        ],
        approvedExtraItemsAmount: 0,
        preTaxAdjustmentsAmount: 0,
      };

      const result = service.calculateBill(request);

      // Verify Stage 3: Taxable Work Value Executed (W_curr) = ₹10,00,000.00
      expect(result.workValuePreGst).toBe('1000000.00');

      // Verify Stage 4: Output Works Contract GST @ 12% = +₹1,20,000.00
      expect(result.outputGstAmount).toBe('120000.00');
      expect(result.gstPercentage).toBe('12.00');

      // Verify Stage 5: Gross Bill Amount (G_post = W_curr + GST) = ₹11,20,000.00
      expect(result.grossBillAmount).toBe('1120000.00');

      // Verify Stage 6: Statutory Tax Deductions
      // IT-TDS 2% on Pre-GST = ₹20,000.00
      const itTds = result.stage6StatutoryDeductions.find((d) => d.ruleCode === 'IT_TDS_194C');
      expect(itTds).toBeDefined();
      expect(itTds?.baseAmount).toBe('1000000.00');
      expect(itTds?.appliedAmount).toBe('20000.00');

      // GST-TDS 2% on Pre-GST = ₹20,000.00
      const gstTds = result.stage6StatutoryDeductions.find((d) => d.ruleCode === 'GST_TDS_SEC51');
      expect(gstTds).toBeDefined();
      expect(gstTds?.baseAmount).toBe('1000000.00');
      expect(gstTds?.appliedAmount).toBe('20000.00');

      // Labour Cess 1% on Pre-GST = ₹10,000.00
      const labourCess = result.stage6StatutoryDeductions.find((d) => d.ruleCode === 'BOCW_LABOUR_CESS');
      expect(labourCess).toBeDefined();
      expect(labourCess?.baseAmount).toBe('1000000.00');
      expect(labourCess?.appliedAmount).toBe('10000.00');

      // Total Stage 6 = ₹50,000.00
      expect(result.totalStage6Deductions).toBe('50000.00');

      // Verify Stage 7: Retention Money @ 5% on Pre-GST = ₹50,000.00
      const retention = result.stage7Recoveries.find((d) => d.ruleCode === 'RETENTION_SD_5');
      expect(retention).toBeDefined();
      expect(retention?.baseAmount).toBe('1000000.00');
      expect(retention?.appliedAmount).toBe('50000.00');
      expect(result.totalStage7Recoveries).toBe('50000.00');

      // Verify Total Statutory & Contractual Deductions (50,000 + 50,000) = ₹1,00,000.00
      expect(result.totalDeductions).toBe('100000.00');

      // Verify Stage 8: Net Payable Amount (11,20,000 - 1,00,000) = ₹10,20,000.00
      expect(result.netPayableAmount).toBe('1020000.00');
    });
  });

  describe('Stage 1: Measurement Book Add (+1) & Deduct (-1) Void Calculations', () => {
    it('should correctly add positive measurements and subtract openings/voids with sign = -1', () => {
      // Main brickwork wall: 10m x 3m x 0.23m = 6.9000 cum (sign +1)
      const wallQty = service.calculateMeasurementQuantity({
        sign: MeasurementSign.ADD,
        numberUnits: 1,
        length: 10.0,
        width: 3.0,
        heightOrDepth: 0.23,
      });
      expect(wallQty.toFixed(4)).toBe('6.9000');

      // Door opening deduction: 1.2m x 2.1m x 0.23m = -0.5796 cum (sign -1)
      const doorDeduction = service.calculateMeasurementQuantity({
        sign: MeasurementSign.DEDUCT,
        numberUnits: 1,
        length: 1.2,
        width: 2.1,
        heightOrDepth: 0.23,
      });
      expect(doorDeduction.toFixed(4)).toBe('-0.5796');

      // Net Quantity for item = 6.9000 - 0.5796 = 6.3204 cum
      const netQty = wallQty.plus(doorDeduction);
      expect(netQty.toFixed(4)).toBe('6.3204');
    });
  });

  describe('Stage 2: Part-Rate Certification', () => {
    it('should calculate current amount accurately based on certified part rate without altering contract rate', () => {
      const request: CalculationRequest = {
        billType: 'RA',
        items: [
          {
            itemNo: 'BOQ-R1',
            unit: 'cum',
            contractRate: 5000.0,
            partRatePct: 80.0, // Certified at 80%
            measurementsTotalQty: 10.0,
            previousCumulativeQty: 0.0,
          },
        ],
        deductionRules: [],
        approvedExtraItemsAmount: 0,
        preTaxAdjustmentsAmount: 0,
      };

      const result = service.calculateBill(request);
      const item = result.items[0];

      expect(item.contractRate).toBe('5000.0000');
      expect(item.partRatePct).toBe('80.0000');
      expect(item.certifiedRate).toBe('4000.0000');
      expect(item.currentQty).toBe('10.0000');
      // 10.0000 * 4000.0000 = ₹40,000.00
      expect(item.currentAmount).toBe('40000.00');
      expect(result.workValuePreGst).toBe('40000.00');
    });
  });

  describe('Stage 7: Retention Ceiling & Cap Enforcement', () => {
    it('should cap retention deduction when contract max cap ceiling is reached', () => {
      const request: CalculationRequest = {
        billType: 'RA',
        items: [
          {
            itemNo: 'BOQ-01',
            unit: 'nos',
            contractRate: 1000000.0,
            partRatePct: 100.0,
            measurementsTotalQty: 1.0,
            previousCumulativeQty: 0.0,
          },
        ],
        deductionRules: [
          {
            ruleCode: 'RETENTION_5PCT',
            label: 'Security Deposit 5%',
            entryCategory: DeductionEntryCategory.RECOVERY,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 5.0, // 5% of 10,00,000 = 50,000
            maxCapAmount: 500000.0, // Cap = 5,00,000
            cumulativePreviousDeduction: 480000.0, // Prior deducted = 4,80,000
            executionOrder: 1,
            isActive: true,
          },
        ],
      };

      const result = service.calculateBill(request);
      const retention = result.stage7Recoveries[0];

      // Raw 5% would be 50,000, but cap remaining is 5,00,000 - 4,80,000 = 20,000
      expect(retention.calculatedAmount).toBe('50000.00');
      expect(retention.appliedAmount).toBe('20000.00');
      expect(retention.capped).toBe(true);
      expect(result.totalStage7Recoveries).toBe('20000.00');
    });
  });

  describe('Post-GST Gross Base Deduction Handling', () => {
    it('should correctly apply deductions configured on POST_GST_GROSS base', () => {
      const request: CalculationRequest = {
        billType: 'RA',
        items: [
          {
            itemNo: 'BOQ-01',
            unit: 'ls',
            contractRate: 100000.0,
            partRatePct: 100.0,
            measurementsTotalQty: 1.0,
            previousCumulativeQty: 0.0,
          },
        ],
        deductionRules: [
          {
            ruleCode: 'GST_18',
            label: 'GST @ 18%',
            entryCategory: DeductionEntryCategory.ADDITION,
            baseSource: DeductionBaseSource.WORK_VALUE,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 18.0,
            executionOrder: 1,
            isActive: true,
          },
          {
            ruleCode: 'POST_GST_RECOVERY',
            label: 'Post-GST Recovery @ 5%',
            entryCategory: DeductionEntryCategory.RECOVERY,
            baseSource: DeductionBaseSource.POST_GST_GROSS,
            calcMethod: DeductionCalcMethod.PERCENTAGE,
            rateOrAmount: 5.0,
            executionOrder: 2,
            isActive: true,
          },
        ],
      };

      const result = service.calculateBill(request);

      expect(result.workValuePreGst).toBe('100000.00');
      expect(result.outputGstAmount).toBe('18000.00');
      expect(result.grossBillAmount).toBe('118000.00');

      const recovery = result.stage7Recoveries[0];
      expect(recovery.baseSource).toBe(DeductionBaseSource.POST_GST_GROSS);
      expect(recovery.baseAmount).toBe('118000.00');
      // 5% on 1,18,000.00 = 5,900.00
      expect(recovery.appliedAmount).toBe('5900.00');
      // Net Payable = 1,18,000 - 5,900 = 1,12,100.00
      expect(result.netPayableAmount).toBe('112100.00');
    });
  });
});
