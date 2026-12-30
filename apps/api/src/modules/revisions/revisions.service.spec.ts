import { RevisionsService } from './revisions.service';
import { ConflictException } from '@nestjs/common';
import { BillStatus } from '@epc-billflow/shared';

describe('RevisionsService — Revision Cloning & Field-Level Diffing', () => {
  let service: RevisionsService;
  let mockDatabaseService: any;
  let mockClient: any;

  beforeEach(() => {
    mockClient = {
      query: jest.fn(),
    };

    mockDatabaseService = {
      getPool: jest.fn().mockReturnValue(mockClient),
      withTransaction: jest.fn(async (callback) => callback(mockClient)),
    };

    service = new RevisionsService(mockDatabaseService);
  });

  describe('cloneToNextRevision', () => {
    it('should clone Revision N into Revision N+1 with items and measurements while preserving old revision', async () => {
      const currentRevId = 'rev-0';
      const billId = 'bill-123';
      const userId = 'user-site-1';

      // 1. Resolve source revision's parent bill.
      mockClient.query.mockResolvedValueOnce({ rows: [{ bill_id: billId }] });

      // 2. Lock parent bill first.
      mockClient.query.mockResolvedValueOnce({
        rows: [{ id: billId, current_revision_id: currentRevId, status: BillStatus.RETURNED }],
      });

      // 3. Lock and load the returned source revision.
      mockClient.query.mockResolvedValueOnce({
        rows: [{
          id: currentRevId,
          bill_id: billId,
          revision_number: 0,
          status: BillStatus.RETURNED,
        }],
      });

      // 4. INSERT new bill_revisions (Revision 1)
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: 'rev-1',
            bill_id: billId,
            revision_number: 1,
            status: BillStatus.DRAFT,
          },
        ],
      });

      // 5. UPDATE bills current_revision_id
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      // 6. SELECT bill_items for Revision 0
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: 'old-item-1',
            boq_item_id: 'boq-1',
            snapshot_item_no: 'BOQ-01',
            snapshot_desc: 'Excavation in ordinary soil',
            snapshot_unit: 'cum',
            contract_rate: '250.0000',
            part_rate_pct: '100.0000',
            certified_rate: '250.0000',
            previous_qty: '0.0000',
            current_qty: '50.0000',
            cumulative_qty: '50.0000',
            current_amount: '12500.00',
          },
        ],
      });

      // 7. INSERT new bill_items for Revision 1
      mockClient.query.mockResolvedValueOnce({
        rows: [{ id: 'new-item-1' }],
      });

      // 8. SELECT measurements for old-item-1
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: 'old-meas-1',
            sign: 1,
            description: 'Section A-B',
            chainage_or_location: 'CH 0+100',
            number_units: '1.0000',
            length: '10.0000',
            width: '5.0000',
            height_or_depth: '1.0000',
            calculated_qty: '50.0000',
            formula_template: 'L*W*H',
          },
        ],
      });

      // 9. INSERT cloned measurement for new-item-1
      mockClient.query.mockResolvedValueOnce({ rows: [{ id: 'new-meas-1' }] });

      const result = await service.cloneToNextRevision(currentRevId, 'Correction notes', { userId });

      expect(result.newRevision.revision_number).toBe(1);
      expect(result.clonedItemsCount).toBe(1);
      expect(result.clonedMeasurementsCount).toBe(1);
    });

    it('rejects cloning when the source revision is already a draft', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-123' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 'bill-123', current_revision_id: 'rev-draft', status: BillStatus.RETURNED }],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'rev-draft', bill_id: 'bill-123', revision_number: 1, status: BillStatus.DRAFT }],
        });

      await expect(
        service.cloneToNextRevision('rev-draft', 'Correction notes', { userId: 'user-1' })
      ).rejects.toBeInstanceOf(ConflictException);
      expect(mockClient.query).toHaveBeenCalledTimes(3);
    });

    it('rejects cloning when the parent bill is not returned', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-123' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 'bill-123', current_revision_id: 'rev-1', status: BillStatus.APPROVED }],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'rev-1', bill_id: 'bill-123', revision_number: 1, status: BillStatus.RETURNED }],
        });

      await expect(
        service.cloneToNextRevision('rev-1', 'Correction notes', { userId: 'user-1' })
      ).rejects.toBeInstanceOf(ConflictException);
      expect(mockClient.query).toHaveBeenCalledTimes(3);
    });

    it('rejects cloning a revision that is no longer current', async () => {
      mockClient.query
        .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-123' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 'bill-123', current_revision_id: 'rev-2', status: BillStatus.RETURNED }],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'rev-1', bill_id: 'bill-123', revision_number: 1, status: BillStatus.RETURNED }],
        });

      await expect(
        service.cloneToNextRevision('rev-1', 'Correction notes', { userId: 'user-1' })
      ).rejects.toBeInstanceOf(ConflictException);
      expect(mockClient.query).toHaveBeenCalledTimes(3);
    });
  });

  describe('diffRevisions', () => {
    it('should compute exact SQL field-level diff identifying item rate and quantity changes', async () => {
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            boq_item_id: 'boq-1',
            item_no: 'BOQ-01',
            description: 'Structural Concrete M25',
            old_part_rate_pct: '80.0000',
            new_part_rate_pct: '100.0000', // Rate certified increased from 80% to 100%
            old_qty: '10.0000',
            new_qty: '12.0000', // Quantity changed from 10 to 12
            old_amount: '40000.00',
            new_amount: '60000.00',
          },
          {
            boq_item_id: 'boq-2',
            item_no: 'BOQ-02',
            description: 'TMT Reinforcement',
            old_part_rate_pct: '100.0000',
            new_part_rate_pct: '100.0000',
            old_qty: '5.0000',
            new_qty: '5.0000', // No change
            old_amount: '350000.00',
            new_amount: '350000.00',
          },
        ],
      });

      const diff = await service.diffRevisions('rev-0', 'rev-1');

      expect(diff.length).toBe(2);
      expect(diff[0].hasChanges).toBe(true);
      expect(diff[0].oldPartRatePct).toBe('80.0000');
      expect(diff[0].newPartRatePct).toBe('100.0000');
      expect(diff[0].oldQty).toBe('10.0000');
      expect(diff[0].newQty).toBe('12.0000');

      expect(diff[1].hasChanges).toBe(false);
    });
  });
});
