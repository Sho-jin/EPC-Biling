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
});
