import { MeasurementsService } from './measurements.service';
import { CalculationsService } from '../calculations/calculations.service';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { MeasurementSign } from '@epc-billflow/shared';

describe('MeasurementsService — Optimistic Concurrency & Add/Deduct Signs', () => {
  let service: MeasurementsService;
  let calculationsService: CalculationsService;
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

    calculationsService = new CalculationsService();
    service = new MeasurementsService(mockDatabaseService, calculationsService);
  });

  describe('Optimistic Concurrency Locking (row_version)', () => {
    it('should reject update with ConflictException when database row_version != client rowVersion', async () => {
      const measId = 'meas-123';

      // Mock database returning current row_version = 2
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: measId,
            bill_item_id: 'item-1',
            sign: 1,
            row_version: 2, // Database has version 2
            number_units: 1,
            length: 10,
            width: 2,
            height_or_depth: 1,
          },
        ],
      });

      // Client submits stale version 1
      await expect(
        service.updateMeasurement(
          measId,
          {
            rowVersion: 1, // Stale version!
            length: 12,
          },
          { userId: 'site-user-1' }
        )
      ).rejects.toThrow(ConflictException);
    });

    it('should allow update and increment row_version when client rowVersion matches database', async () => {
      const measId = 'meas-123';
      const billItemId = 'item-1';

      // 1. SELECT measurement with row_version = 1
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: measId,
            bill_item_id: billItemId,
            sign: 1,
            row_version: 1,
            number_units: 1,
            length: 10,
            width: 2,
            height_or_depth: 1,
          },
        ],
      });

      // 2. UPDATE measurement to row_version = 2
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: measId,
            row_version: 2,
            calculated_qty: '24.0000',
          },
        ],
      });

      // 3. SELECT parent bill item
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: billItemId,
            certified_rate: '1000.0000',
            previous_qty: '0.0000',
          },
        ],
      });

      // 4. SELECT SUM(calculated_qty)
      mockClient.query.mockResolvedValueOnce({
        rows: [{ current_qty: '24.0000' }],
      });

      // 5. UPDATE bill_items totals
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      const updated = await service.updateMeasurement(
        measId,
        {
          rowVersion: 1, // Matches DB version
          length: 12,
        },
        { userId: 'site-user-1' }
      );

      expect(updated.row_version).toBe(2);
      expect(mockClient.query).toHaveBeenCalledTimes(5);
    });
  });

  describe('Add (+1) and Deduct (-1) Sign Calculations', () => {
    it('should compute negative calculated_qty for deduction void rows with sign = -1', async () => {
      const billItemId = 'item-1';

      // Mock item lookup
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: billItemId,
            certified_rate: '2000.0000',
            previous_qty: '0.0000',
          },
        ],
      });

      // Mock insert measurement
      mockClient.query.mockResolvedValueOnce({
        rows: [
          {
            id: 'meas-void',
            sign: -1,
            calculated_qty: '-2.0000',
            row_version: 1,
          },
        ],
      });

      // Mock sum and update
      mockClient.query.mockResolvedValueOnce({ rows: [{ current_qty: '8.0000' }] });
      mockClient.query.mockResolvedValueOnce({ rows: [] });

      const meas = await service.createMeasurement(
        billItemId,
        {
          sign: MeasurementSign.DEDUCT, // -1
          numberUnits: 1,
          length: 2,
          width: 1,
          heightOrDepth: 1,
          description: 'Door window void',
        },
        { userId: 'site-user-1' }
      );

      expect(meas.sign).toBe(-1);
      expect(meas.calculated_qty).toBe('-2.0000');
    });
  });
});
