import { MeasurementsService } from './measurements.service';
import { CalculationsService } from '../calculations/calculations.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MeasurementSign } from '@epc-billflow/shared';

describe('MeasurementsService — authorization, revision integrity and concurrency', () => {
  let service: MeasurementsService;
  let mockDatabaseService: any;
  let mockClient: any;
  const user = { userId: 'site-user-1', companyId: 'company-1' };

  const editableItem = (overrides: Record<string, unknown> = {}) => ({
    id: 'item-1',
    certified_rate: '2000.0000',
    previous_qty: '0.0000',
    revision_id: 'rev-current',
    revision_status: 'DRAFT',
    bill_id: 'bill-1',
    bill_status: 'DRAFT',
    current_revision_id: 'rev-current',
    company_id: 'company-1',
    is_assigned: true,
    ...overrides,
  });

  beforeEach(() => {
    mockClient = { query: jest.fn() };
    mockDatabaseService = {
      withTransaction: jest.fn(async (callback) => callback(mockClient)),
    };
    service = new MeasurementsService(mockDatabaseService, new CalculationsService());
  });

  it('rejects a cross-company measurement mutation', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [editableItem({ company_id: 'company-2' })] });
    await expect(
      service.createMeasurement('item-1', { sign: MeasurementSign.ADD }, user)
    ).rejects.toThrow(ForbiddenException);
    expect(mockClient.query).toHaveBeenCalledTimes(1);
  });

  it('rejects a user who is not assigned to the project', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [editableItem({ is_assigned: false })] });
    await expect(
      service.createMeasurement('item-1', { sign: MeasurementSign.ADD }, user)
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects edits to a historical revision', async () => {
    mockClient.query.mockResolvedValueOnce({
      rows: [editableItem({ current_revision_id: 'rev-new' })],
    });
    await expect(
      service.createMeasurement('item-1', { sign: MeasurementSign.ADD }, user)
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects edits when the bill is submitted', async () => {
    mockClient.query.mockResolvedValueOnce({
      rows: [editableItem({ bill_status: 'SUBMITTED', revision_status: 'SUBMITTED' })],
    });
    await expect(
      service.createMeasurement('item-1', { sign: MeasurementSign.ADD }, user)
    ).rejects.toThrow(BadRequestException);
  });

  it('allows an assigned user to add a measurement and preserves zero dimensions', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [editableItem()] })
      .mockResolvedValueOnce({ rows: [{ id: 'meas-1', calculated_qty: '0.0000' }] })
      .mockResolvedValueOnce({ rows: [{ current_qty: '0.0000' }] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.createMeasurement(
      'item-1',
      { sign: MeasurementSign.ADD, length: 0 },
      user
    );

    expect(result.id).toBe('meas-1');
    expect(mockClient.query.mock.calls[1][1][5]).toBe(0);
  });

  it('rejects a stale row version after locking and authorizing the parent item', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ bill_item_id: 'item-1' }] })
      .mockResolvedValueOnce({ rows: [editableItem()] })
      .mockResolvedValueOnce({
        rows: [{ id: 'meas-1', bill_item_id: 'item-1', row_version: 2 }],
      });

    await expect(
      service.updateMeasurement('meas-1', { rowVersion: 1, length: 12 }, user)
    ).rejects.toThrow(ConflictException);
    expect(mockClient.query).toHaveBeenCalledTimes(3);
  });

  it('updates a measurement and recalculates totals', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ bill_item_id: 'item-1' }] })
      .mockResolvedValueOnce({ rows: [editableItem()] })
      .mockResolvedValueOnce({
        rows: [{
          id: 'meas-1', bill_item_id: 'item-1', sign: 1, row_version: 1,
          number_units: 1, length: 10, width: 2, height_or_depth: 1,
        }],
      })
      .mockResolvedValueOnce({ rows: [{ id: 'meas-1', row_version: 2 }] })
      .mockResolvedValueOnce({ rows: [{ current_qty: '24.0000' }] })
      .mockResolvedValueOnce({ rows: [] });

    const updated = await service.updateMeasurement('meas-1', { rowVersion: 1, length: 12 }, user);
    expect(updated.row_version).toBe(2);
    expect(mockClient.query).toHaveBeenCalledTimes(6);
  });

  it('requires delete authorization and deletes an assigned measurement', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ bill_item_id: 'item-1' }] })
      .mockResolvedValueOnce({ rows: [editableItem()] })
      .mockResolvedValueOnce({ rows: [{ id: 'meas-1', bill_item_id: 'item-1', row_version: 1 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ current_qty: '0.0000' }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.deleteMeasurement('meas-1', 1, user)).resolves.toEqual({
      success: true,
      deletedId: 'meas-1',
    });
  });

  it('rejects invalid row versions', async () => {
    await expect(service.deleteMeasurement('meas-1', 0, user)).rejects.toThrow(BadRequestException);
    await expect(service.updateMeasurement('meas-1', { rowVersion: 1.5 }, user)).rejects.toThrow(
      BadRequestException
    );
    expect(mockClient.query).not.toHaveBeenCalled();
  });

  it('returns not found when the measurement does not exist', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [] });
    await expect(service.deleteMeasurement('missing', 1, user)).rejects.toThrow(NotFoundException);
  });
});
