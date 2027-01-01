import { BadRequestException } from '@nestjs/common';
import { DocumentsService } from './documents.service';

describe('DocumentsService upload validation', () => {
  const databaseService = { getPool: jest.fn() } as any;
  let service: DocumentsService;

  beforeEach(() => {
    service = new DocumentsService(databaseService);
    jest.clearAllMocks();
  });

  const officeBuffer = (entry: string) => Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]),
    Buffer.from('[Content_Types].xml'),
    Buffer.from(entry),
  ]);

  const upload = (overrides: Record<string, unknown> = {}) => {
    const buffer = Buffer.from('%PDF-1.7 test payload');
    return {
      fieldname: 'file',
      originalname: 'support.pdf',
      encoding: '7bit',
      mimetype: 'application/pdf',
      size: buffer.length,
      buffer,
      ...overrides,
    } as any;
  };

  it('accepts a PDF with matching signature and extension', async () => {
    const file = upload();
    await expect((service as any).validateUpload(file, 'MB_SHEET')).resolves.toBe('support.pdf');
  });

  it('accepts JPEG and PNG signatures', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(service.validateMagicBytes(jpeg, 'image/jpeg')).toBe(true);
    expect(service.validateMagicBytes(png, 'image/png')).toBe(true);
  });

  it('accepts DOCX and XLSX only when their package entries are present', () => {
    expect(service.validateMagicBytes(
      officeBuffer('word/document.xml'),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )).toBe(true);
    expect(service.validateMagicBytes(
      officeBuffer('xl/workbook.xml'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )).toBe(true);
    expect(service.validateMagicBytes(
      officeBuffer('xl/workbook.xml'),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )).toBe(false);
  });

  it('rejects generic ZIP files and unknown MIME types', () => {
    const zip = officeBuffer('random/content.bin');
    expect(service.validateMagicBytes(zip, 'application/zip')).toBe(false);
    expect(service.validateMagicBytes(Buffer.from('anything-at-all'), 'text/plain')).toBe(false);
  });

  it('rejects a file extension that does not match its MIME type', async () => {
    const file = upload({ originalname: 'support.docx' });
    await expect((service as any).validateUpload(file, 'MB_SHEET')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported document categories before accessing the database', async () => {
    await expect(service.uploadDocument(
      'bill-1', null, 'UNAPPROVED_CATEGORY', upload(),
      { userId: 'user-1', companyId: 'company-1', role: 'SITE_ENGINEER' },
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(databaseService.getPool).not.toHaveBeenCalled();
  });

  it('rejects a declared size that differs from the uploaded buffer', async () => {
    const file = upload({ size: 999 });
    await expect((service as any).validateUpload(file, 'MB_SHEET')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported MIME types', async () => {
    const file = upload({ mimetype: 'application/zip' });
    await expect((service as any).validateUpload(file, 'MB_SHEET')).rejects.toBeInstanceOf(BadRequestException);
  });
});
