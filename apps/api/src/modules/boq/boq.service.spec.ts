import { BoqService } from './boq.service';
import * as ExcelJS from 'exceljs';

describe('BoqService — Two-Step Excel BOQ Import', () => {
  let service: BoqService;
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

    service = new BoqService(mockDatabaseService);
  });

  it('should parse valid Excel BOQ workbook, calculate item amounts, and flag duplicate item numbers', async () => {
    // Generate in-memory Excel workbook using ExcelJS
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('BOQ');

    sheet.columns = [
      { header: 'Item No', key: 'itemNo', width: 15 },
      { header: 'Description', key: 'description', width: 35 },
      { header: 'Unit', key: 'unit', width: 10 },
      { header: 'Quantity', key: 'qty', width: 15 },
      { header: 'Rate', key: 'rate', width: 15 },
      { header: 'Category', key: 'category', width: 20 },
    ];

    sheet.addRow({
      itemNo: '1.01',
      description: 'Earthwork excavation in all soils',
      unit: 'cum',
      qty: 1000,
      rate: 250,
      category: 'Civil Works',
    });

    sheet.addRow({
      itemNo: '1.02',
      description: 'PCC 1:4:8 under foundations',
      unit: 'cum',
      qty: 200,
      rate: 4500,
      category: 'Civil Works',
    });

    // Add duplicate row to test duplicate detection
    sheet.addRow({
      itemNo: '1.01',
      description: 'Duplicate earthwork item',
      unit: 'cum',
      qty: 500,
      rate: 250,
      category: 'Civil Works',
    });

    const arrayBuf = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.from(arrayBuf);

    const preview = await service.previewExcel('contract-123', buffer);

    expect(preview.totalRows).toBe(3);
    expect(preview.validCount).toBe(2);
    expect(preview.invalidCount).toBe(1);

    // Verify first row calculations: 1000 * 250 = 2,50,000.00
    expect(preview.items[0].itemNo).toBe('1.01');
    expect(preview.items[0].contractQty).toBe('1000.0000');
    expect(preview.items[0].rate).toBe('250.0000');
    expect(preview.items[0].amount).toBe('250000.00');

    // Verify duplicate error
    expect(preview.errors[0].itemNo).toBe('1.01');
    expect(preview.errors[0].error).toContain("Duplicate item number '1.01'");
  });
});
