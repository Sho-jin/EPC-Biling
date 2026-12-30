import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BoqService } from './boq.service';
import * as ExcelJS from 'exceljs';

describe('BoqService — Two-Step Excel BOQ Import', () => {
  let service: BoqService;
  let mockDatabaseService: any;
  let mockClient: any;

  beforeEach(() => {
    mockClient = { query: jest.fn() };
    mockDatabaseService = {
      getPool: jest.fn().mockReturnValue(mockClient),
      withTransaction: jest.fn(async (callback) => callback(mockClient)),
    };
    service = new BoqService(mockDatabaseService);
  });

  async function makeWorkbook(rows: Array<Record<string, unknown>>) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('BOQ');
    sheet.addRow(['Item No', 'Description', 'Unit', 'Quantity', 'Rate', 'Category']);
    rows.forEach((row) => sheet.addRow([
      row.itemNo, row.description, row.unit, row.qty, row.rate, row.category,
    ]));
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  it('parses valid rows, calculates amount, and flags case-insensitive duplicates', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [{ id: 'contract-123' }] });
    const buffer = await makeWorkbook([
      { itemNo: '1.01', description: 'Earthwork', unit: 'cum', qty: 1000, rate: 250 },
      { itemNo: '1.02', description: 'PCC', unit: 'cum', qty: 200, rate: 4500 },
      { itemNo: ' 1.01 ', description: 'Duplicate', unit: 'cum', qty: 500, rate: 250 },
    ]);
    const preview = await service.previewExcel('project-1', 'contract-123', buffer);
    expect(preview.totalRows).toBe(3);
    expect(preview.validCount).toBe(2);
    expect(preview.invalidCount).toBe(1);
    expect(preview.items[0].amount).toBe('250000.00');
    expect(preview.errors[0].error).toContain('Duplicate item number');
  });

  it('rejects a contract that does not belong to the route project', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [] });
    await expect(service.previewExcel('project-a', 'contract-b', Buffer.from('x')))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an oversized workbook before parsing', async () => {
    const buffer = Buffer.alloc(10 * 1024 * 1024 + 1);
    await expect(service.previewExcel('p', 'c', buffer)).rejects.toThrow('must not exceed 10 MB');
  });

  it('rejects malformed workbook content', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [{ id: 'c' }] });
    await expect(service.previewExcel('p', 'c', Buffer.from('not xlsx')))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid commit item values and duplicates before opening a transaction', async () => {
    await expect(service.commitExcel('p', 'c', [{
      itemNo: 'A', description: 'Work', unit: 'cum',
      contractQty: 'NaN', rate: '5', amount: '0',
    }])).rejects.toBeInstanceOf(BadRequestException);
    expect(mockDatabaseService.withTransaction).not.toHaveBeenCalled();

    await expect(service.commitExcel('p', 'c', [
      { itemNo: 'A', description: 'Work', unit: 'cum', contractQty: '1', rate: '5', amount: '5' },
      { itemNo: ' a ', description: 'Work 2', unit: 'cum', contractQty: '1', rate: '5', amount: '5' },
    ])).rejects.toThrow('Duplicate item number');
  });

  it('recalculates the amount on the server and locks contract before version allocation', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ id: 'contract-1' }] })
      .mockResolvedValueOnce({ rows: [{ next_version: 4 }] })
      .mockResolvedValueOnce({ rows: [{ id: 'boq-1', amount: '20.00', version: 4 }] });

    const result = await service.commitExcel('project-1', 'contract-1', [{
      itemNo: 'A1', description: 'Earthwork', unit: 'cum',
      contractQty: '2', rate: '10', amount: '999999999.99',
    }]);

    expect(result.version).toBe(4);
    expect(mockClient.query.mock.calls[0][0]).toContain('FOR UPDATE');
    expect(mockClient.query.mock.calls[2][1][7]).toBe('20.00');
  });

  it('rejects project-contract mismatch during commit', async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [] });
    await expect(service.commitExcel('wrong-project', 'contract-1', [{
      itemNo: 'A1', description: 'Earthwork', unit: 'cum',
      contractQty: '2', rate: '10', amount: '20',
    }])).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects empty and excessive imports', async () => {
    await expect(service.commitExcel('p', 'c', [])).rejects.toBeInstanceOf(BadRequestException);
    const items = Array.from({ length: 5001 }, (_, i) => ({
      itemNo: `I${i}`, description: 'Work', unit: 'cum',
      contractQty: '1', rate: '1', amount: '1',
    }));
    await expect(service.commitExcel('p', 'c', items)).rejects.toThrow('must not exceed 5000');
  });
});
