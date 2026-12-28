import { ApprovalsService } from './approvals.service';
import { RevisionsService } from '../revisions/revisions.service';
import { DatabaseService } from '../../database/database.service';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { BillStatus } from '@epc-billflow/shared';

describe('ApprovalsService — Separation of Duties & State Controls', () => {
  let service: ApprovalsService;
  let mockDatabaseService: any;
  let mockRevisionsService: any;
  let mockClient: any;
  const scopedUser = (userId: string) => ({ userId, companyId: 'company-1', role: 'COMPANY_ADMIN' });

  beforeEach(() => {
    mockClient = {
      query: jest.fn(),
    };

    mockDatabaseService = {
      getPool: jest.fn().mockReturnValue(mockClient),
      withTransaction: jest.fn(async (callback) => callback(mockClient)),
    };

    mockRevisionsService = {
      cloneToNextRevision: jest.fn(),
    };

    service = new ApprovalsService(mockDatabaseService, mockRevisionsService);
  });

  describe('Creator != Approver Enforcement (Blueprint Section 1.4 & 4.3)', () => {
    it('should throw ForbiddenException when the bill creator attempts to approve their own bill', async () => {
      const creatorUserId = 'user-creator-123';
      const revisionId = 'rev-1';

      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: 'bill-1', project_id: 'project-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({
        rows: [
          {
            id: revisionId,
            revision_number: 0,
            bill_id: 'bill-1',
            bill_number: 'RA/001',
            status: BillStatus.SUBMITTED,
            created_by: creatorUserId, // Creator is user-creator-123
            parent_bill_id: 'bill-1',
          },
        ],
      });

      // Approver is the SAME user as creator
      await expect(
        service.approveBill(revisionId, scopedUser(creatorUserId))
      ).rejects.toThrow(ForbiddenException);

      expect(mockClient.query).toHaveBeenCalledTimes(2);
    });

    it('should approve the bill successfully when approver is distinct from creator', async () => {
      const creatorUserId = 'user-creator-123';
      const approverUserId = 'user-hq-approver-456';
      const revisionId = 'rev-1';
      const billId = 'bill-1';

      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: billId, project_id: 'project-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: revisionId,
              revision_number: 0,
              bill_id: billId,
              bill_number: 'RA/001',
              status: BillStatus.SUBMITTED,
              created_by: creatorUserId,
              parent_bill_id: billId,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }) // UPDATE bill_revisions
        .mockResolvedValueOnce({
          rows: [{ id: billId, status: BillStatus.APPROVED, bill_number: 'RA/001' }],
        }) // UPDATE bills
        .mockResolvedValueOnce({ rows: [] }); // INSERT audit_logs

      const result = await service.approveBill(revisionId, scopedUser(approverUserId));

      expect(result.success).toBe(true);
      expect(result.bill.status).toBe(BillStatus.APPROVED);
      expect(mockClient.query).toHaveBeenCalledTimes(5);
    });
  });

  describe('Return Bill & Resubmission Flow', () => {
    it('should require a mandatory correction note when returning a bill', async () => {
      mockClient.query.mockResolvedValueOnce({
        rows: [{ id: 'bill-1', project_id: 'project-1', company_id: 'company-1' }],
      });
      await expect(
        service.returnBill('rev-1', '', scopedUser('hq-user-1'))
      ).rejects.toThrow(BadRequestException);
    });

    it('should transition status to RETURNED and trigger revision cloning', async () => {
      const revisionId = 'rev-0';
      const billId = 'bill-1';
      const returnNote = 'Discrepancy in measurement chainage 12+400';

      mockClient.query
        .mockResolvedValueOnce({ rows: [{ id: billId, project_id: 'project-1', company_id: 'company-1' }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: revisionId,
              revision_number: 0,
              parent_bill_id: billId,
              bill_number: 'RA/001',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }) // UPDATE bill_revisions
        .mockResolvedValueOnce({ rows: [] }) // UPDATE bills
        .mockResolvedValueOnce({ rows: [] }); // INSERT audit_logs

      mockRevisionsService.cloneToNextRevision.mockResolvedValueOnce({
        previousRevision: { id: revisionId, revision_number: 0 },
        newRevision: { id: 'rev-1', revision_number: 1, status: BillStatus.DRAFT },
        clonedItemsCount: 5,
        clonedMeasurementsCount: 12,
      });

      const result = await service.returnBill(revisionId, returnNote, scopedUser('hq-user-1'));

      expect(result.newRevision.revision_number).toBe(1);
      expect(mockRevisionsService.cloneToNextRevision).toHaveBeenCalledWith(
        revisionId,
        returnNote,
        scopedUser('hq-user-1')
      );
    });
  });
});
