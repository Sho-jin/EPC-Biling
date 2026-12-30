import { BillsService } from './bills.service';
import { CalculationsService } from '../calculations/calculations.service';
import { BillStatus, BillType } from '@epc-billflow/shared';
import { BadRequestException } from '@nestjs/common';

describe('BillsService — Bill Lifecycle, Sequences & Idempotency', () => {
  let service: BillsService;
  let calculationsService: CalculationsService;
  let mockDatabaseService: any;
  let mockBillSequencesService: any;
  let mockClient: any;

  beforeEach(() => {
    mockClient = {
      query: jest.fn(),
    };

    mockDatabaseService = {
      getPool: jest.fn().mockReturnValue(mockClient),
      withTransaction: jest.fn(async (callback) => callback(mockClient)),
    };

    mockBillSequencesService = {
      acquireNextBillNumber: jest.fn().mockResolvedValue({
        sequenceNumber: 1,
        formattedBillNumber: 'RA/001',
      }),
    };

    calculationsService = new CalculationsService();
    service = new BillsService(
      mockDatabaseService,
      mockBillSequencesService,
      calculationsService
    );
  });

  describe('createDraftBill', () => {
    it('should acquire sequential bill number and clone active BOQ items into Revision 0', async () => {
      // 1. Validate project/contract tenant scope.
      mockClient.query.mockResolvedValueOnce({
        rows: [{ project_id: 'p-1', company_id: 'company-1', contract_id: 'c-1' }],
      });
      // 2. Validate the site user's project assignment.
      mockClient.query.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

      // 3. INSERT bill
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: 'bill-1',
            bill_number: 'RA/001',
            status: BillStatus.DRAFT,
          },
        ],
      });

      // 2. INSERT bill_revisions
      mockClient.query.mockResolvedValueOnce({
        rows: [{ id: 'rev-0', revision_number: 0, status: BillStatus.DRAFT }],
      });

      // 3. UPDATE bills current_revision_id
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      // 4. SELECT boq_items
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: 'boq-1',
            item_no: 'BOQ-01',
            description: 'Item 1',
            unit: 'sqm',
            rate: '150.0000',
            prior_approved_qty: '0.0000',
          },
        ],
      });

      // 5. INSERT bill_items
      mockClient.query.mockResolvedValueOnce({ rows: [{ id: 'item-1' }] });

      // 6. INSERT audit_logs
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      const res = await service.createDraftBill(
        {
          projectId: 'p-1',
          contractId: 'c-1',
          billType: BillType.RA,
          billingPeriodStart: '2026-11-01',
          billingPeriodEnd: '2026-11-30',
          billDate: '2026-11-29',
        },
        { userId: 'site-user-1', companyId: 'company-1', role: 'SITE_ENGINEER' }
      );

      expect(res.bill.bill_number).toBe('RA/001');
      expect(res.revision.revision_number).toBe(0);
      expect(mockBillSequencesService.acquireNextBillNumber).toHaveBeenCalledWith(
        'p-1',
        'c-1',
        BillType.RA
      );
    });

    it('should reject bill creation for a project in another company before allocating a number', async () => {
      mockClient.query.mockResolvedValueOnce({
        rows: [{ project_id: 'p-1', company_id: 'company-other', contract_id: 'c-1' }],
      });

      await expect(
        service.createDraftBill(
          {
            projectId: 'p-1',
            contractId: 'c-1',
            billType: BillType.RA,
            billingPeriodStart: '2026-11-01',
            billingPeriodEnd: '2026-11-30',
            billDate: '2026-11-29',
          },
          { userId: 'site-user-1', companyId: 'company-1', role: 'SITE_ENGINEER' }
        )
      ).rejects.toThrow('Cannot create a bill for another company');

      expect(mockBillSequencesService.acquireNextBillNumber).not.toHaveBeenCalled();
    });
  });

  describe('submitBill & Idempotency', () => {
    it('should return cached response when idempotency key is replayed', async () => {
      const idempotencyKey = 'mobile-req-abc-123';
      const cachedPayload = {
        bill: { id: 'bill-1', status: BillStatus.SUBMITTED },
        calculationSnapshot: { netPayableAmount: '1020000.00' },
      };

      // Mock pool returning existing cached idempotency key
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            response_status: 200,
            response_body: cachedPayload,
          },
        ],
      });

      const result = await service.submitBill('bill-1', idempotencyKey, {
        userId: 'user-1',
      });

      expect(result).toEqual(cachedPayload);
      // withTransaction should NOT have been invoked
      expect(mockDatabaseService.withTransaction).not.toHaveBeenCalled();
    });

    it('should reject submission if bill is in non-submittable state (e.g. APPROVED)', async () => {
      // 1. Check idempotency: none
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      // 2. Fetch bill: status is already APPROVED
      mockClient.query.mockResolvedValueOnce({
        rows: [{ id: 'bill-1', status: BillStatus.APPROVED }],
      });

      await expect(
        service.submitBill('bill-1', 'new-key', { userId: 'user-1' })
      ).rejects.toThrow(BadRequestException);
    });
  });


  describe('Payment ledger', () => {
    const paymentUser = {
      userId: 'accounts-1',
      companyId: 'company-1',
      role: 'ACCOUNTS_EXECUTIVE',
    };
    const paymentDto = {
      amount: '40.00',
      paymentMode: 'NEFT',
      referenceNo: 'UTR-001',
      paymentDate: '2026-12-30',
      remarks: 'Part payment',
    };

    it('rejects impossible calendar dates before opening a transaction', async () => {
      await expect(
        service.recordPayment('bill-1', { ...paymentDto, paymentDate: '2026-02-31' }, paymentUser, 'bad-date-key')
      ).rejects.toThrow('Payment mode, reference number and valid payment date are required');
      expect(mockDatabaseService.withTransaction).not.toHaveBeenCalled();
    });

    it('records a valid payment and updates the bill status', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', status: BillStatus.APPROVED, current_revision_id: 'rev-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [] }) // idempotency lookup
        .mockResolvedValueOnce({ rows: [{ calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ paid: '0.00', reversed: '0.00' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // audit log
        .mockResolvedValueOnce({ rows: [] }) // UPDATE bills status and capture payment origin
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.PARTIALLY_PAID, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '0.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] });

      const result = await service.recordPayment('bill-1', paymentDto, paymentUser, 'pay-key-1');

      expect(result.totalPaidAmount).toBe('40.00');
      expect(result.balanceRemaining).toBe('60.00');
      expect(mockClient.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), ['payment:pay-key-1']);
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO payments'),
        expect.arrayContaining(['bill-1', 'company-1', '40.00', 'NEFT', 'UTR-001'])
      );
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE bills SET status=$1'),
        [BillStatus.PARTIALLY_PAID, '0.00', '0.00', 'bill-1']
      );
    });

    it('returns the existing payment summary for an identical idempotent replay', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', status: BillStatus.PARTIALLY_PAID, company_id: 'company-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-1', recorded_by: 'accounts-1', amount: '40.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30', remarks: 'Part payment' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.PARTIALLY_PAID, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '0.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] });

      const result = await service.recordPayment('bill-1', paymentDto, paymentUser, 'pay-key-1');

      expect(result.totalPaidAmount).toBe('40.00');
      expect(mockClient.query).not.toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO payments'),
        expect.anything()
      );
    });

    it('rejects reuse of a payment idempotency key with a different amount', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-1', recorded_by: 'accounts-1', amount: '41.00', payment_mode: 'NEFT', reference_no: 'UTR-001' }] });

      await expect(
        service.recordPayment('bill-1', paymentDto, paymentUser, 'pay-key-1')
      ).rejects.toThrow('Idempotency key was already used for a different payment request');
    });

    it('rejects payment recording for another company', async () => {
      mockClient.query.mockResolvedValueOnce({
        rows: [{ id: 'bill-1', company_id: 'company-other' }],
      });

      await expect(
        service.recordPayment('bill-1', paymentDto, paymentUser, 'pay-key-1')
      ).rejects.toThrow('Cannot record payment for another company');
    });

    it('rejects an amount greater than the outstanding payable', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', status: BillStatus.APPROVED, current_revision_id: 'rev-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ paid: '80.00', reversed: '0.00' }] });

      await expect(
        service.recordPayment('bill-1', { ...paymentDto, amount: '30.00' }, paymentUser, 'pay-key-2')
      ).rejects.toThrow('Payment exceeds remaining balance');
    });

    it('reverses a payment and recalculates the bill status', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', company_id: 'company-1', payment_origin_status: BillStatus.APPROVED }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [] }) // reversal idempotency lookup
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00' }] })
        .mockResolvedValueOnce({ rows: [{ reversed: '0.00' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'reversal-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // audit log
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.PARTIALLY_PAID, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '10.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] })
        .mockResolvedValueOnce({ rows: [] }) // UPDATE bills status
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.PARTIALLY_PAID, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '10.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] });

      const result = await service.reversePayment(
        'bill-1',
        'payment-1',
        { amount: '10.00', reason: 'Bank reversal' },
        paymentUser,
        'reverse-key-1'
      );

      expect(result.totalPaidAmount).toBe('30.00');
      expect(mockClient.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), ['reversal:reverse-key-1']);
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE bills SET status=$1'),
        [BillStatus.PARTIALLY_PAID, 'bill-1']
      );
    });

    it('restores the original bill status when the final net payment is fully reversed', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', company_id: 'company-1', payment_origin_status: BillStatus.APPROVED }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [] }) // reversal idempotency lookup
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00' }] })
        .mockResolvedValueOnce({ rows: [{ reversed: '0.00' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'reversal-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // audit log
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.PARTIALLY_PAID, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '40.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] })
        .mockResolvedValueOnce({ rows: [] }) // restore original status and clear origin
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.APPROVED, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '40.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] });

      const result = await service.reversePayment(
        'bill-1', 'payment-1', { amount: '40.00', reason: 'Full bank reversal' }, paymentUser, 'reverse-key-full'
      );

      expect(result.totalPaidAmount).toBe('0.00');
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('status=COALESCE(payment_origin_status, $1)'),
        [BillStatus.PAYMENT_PENDING, 'bill-1']
      );
    });

    it('returns the summary for an identical reversal idempotency replay', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [{ payment_id: 'payment-1', reversed_by: 'accounts-1', amount: '10.00', reason: 'Bank reversal' }] })
        .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-1' }] }) // payment belongs to this bill
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', bill_number: 'RA/001', status: BillStatus.PARTIALLY_PAID, calculation_snapshot: { netPayableAmount: '100.00' } }] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00', reversed_amount: '10.00', payment_mode: 'NEFT', reference_no: 'UTR-001', payment_date: '2026-12-30' }] });


      const result = await service.reversePayment(
        'bill-1',
        'payment-1',
        { amount: '10.00', reason: 'Bank reversal' },
        paymentUser,
        'reverse-key-1'
      );

      expect(result.totalPaidAmount).toBe('30.00');
      expect(mockClient.query).not.toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO payment_reversals'),
        expect.anything()
      );
    });

    it('rejects a reversal greater than the unreversed payment amount', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({ rows: [] }) // advisory transaction lock
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ id: 'payment-1', amount: '40.00' }] })
        .mockResolvedValueOnce({ rows: [{ reversed: '15.00' }] });

      await expect(
        service.reversePayment(
          'bill-1',
          'payment-1',
          { amount: '30.00', reason: 'Correction' },
          paymentUser,
          'reverse-key-2'
        )
      ).rejects.toThrow('Reversal exceeds unreversed payment amount');
    });
  });

});
