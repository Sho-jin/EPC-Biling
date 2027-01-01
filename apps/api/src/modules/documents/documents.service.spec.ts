import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { DocumentsService } from './documents.service';

describe('DocumentsService upload validation and persistence', () => {
  let pool: any;
  let client: any;
  let databaseService: any;
  let service: DocumentsService;
  let s3Send: jest.Mock;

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

  const user = { userId: 'user-1', companyId: 'company-1', role: 'HQ_APPROVER' };
  const billRow = { id: 'bill-1', project_id: 'project-1', company_id: 'company-1' };
  const savedDocument = {
    id: 'document-1', bill_id: 'bill-1', file_name: 'support.pdf', storage_key: 'bills/bill-1/uploads/key',
  };

  beforeEach(() => {
    client = { query: jest.fn(), release: jest.fn() };
    pool = {
      query: jest.fn().mockResolvedValue({ rows: [billRow] }),
      connect: jest.fn().mockResolvedValue(client),
    };
    databaseService = { getPool: jest.fn().mockReturnValue(pool) };
    service = new DocumentsService(databaseService);
    s3Send = jest.fn().mockResolvedValue({});
    (service as any).s3Client.send = s3Send;
  });

  it('accepts a PDF with matching signature and extension', async () => {
    await expect((service as any).validateUpload(upload(), 'MB_SHEET')).resolves.toBe('support.pdf');
  });

  it('accepts JPEG and PNG signatures', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(service.validateMagicBytes(jpeg, 'image/jpeg')).toBe(true);
    expect(service.validateMagicBytes(png, 'image/png')).toBe(true);
  });

  it('accepts DOCX and XLSX only when their package entries are present', () => {
    expect(service.validateMagicBytes(officeBuffer('word/document.xml'),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(true);
    expect(service.validateMagicBytes(officeBuffer('xl/workbook.xml'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(true);
    expect(service.validateMagicBytes(officeBuffer('xl/workbook.xml'),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(false);
  });

  it('rejects generic ZIP files and unknown MIME types', () => {
    expect(service.validateMagicBytes(officeBuffer('random/content.bin'), 'application/zip')).toBe(false);
    expect(service.validateMagicBytes(Buffer.from('anything-at-all'), 'text/plain')).toBe(false);
  });

  it('rejects a file extension that does not match its MIME type', async () => {
    await expect((service as any).validateUpload(upload({ originalname: 'support.docx' }), 'MB_SHEET'))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported document categories before accessing the database', async () => {
    await expect(service.uploadDocument('bill-1', null, 'UNAPPROVED_CATEGORY', upload(), user))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(databaseService.getPool).not.toHaveBeenCalled();
  });

  it('rejects a declared size that differs from the uploaded buffer', async () => {
    await expect((service as any).validateUpload(upload({ size: 999 }), 'MB_SHEET'))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported MIME types', async () => {
    await expect((service as any).validateUpload(upload({ mimetype: 'application/zip' }), 'MB_SHEET'))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a blank idempotency key', async () => {
    await expect(service.uploadDocument('bill-1', null, 'MB_SHEET', upload(), user, '   '))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('persists document metadata and idempotency response in one transaction', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // advisory lock
      .mockResolvedValueOnce({ rows: [] }) // idempotency lookup
      .mockResolvedValueOnce({ rows: [savedDocument] }) // document insert
      .mockResolvedValueOnce({ rows: [] }) // idempotency insert
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    const result = await service.uploadDocument('bill-1', null, 'MB_SHEET', upload(), user, 'request-1');
    expect(result).toEqual(savedDocument);
    expect(s3Send).toHaveBeenCalledTimes(1);
    expect(s3Send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
    expect(client.query.mock.calls.map((call: any[]) => call[0])).toContain('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  it('returns a cached document for an identical retry without uploading again', async () => {
    const file = upload();
    const fingerprint = (service as any).buildUploadFingerprint('bill-1', null, 'MB_SHEET', file);
    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{
        user_id: user.userId,
        endpoint: '/documents/upload',
        response_body: { requestFingerprint: fingerprint, document: savedDocument },
      }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.uploadDocument('bill-1', null, 'MB_SHEET', file, user, 'request-1'))
      .resolves.toEqual(savedDocument);
    expect(s3Send).not.toHaveBeenCalled();
  });

  it('rejects reuse of an idempotency key with different file contents', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{
        user_id: user.userId,
        endpoint: '/documents/upload',
        response_body: { requestFingerprint: 'different-fingerprint', document: savedDocument },
      }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.uploadDocument('bill-1', null, 'MB_SHEET', upload(), user, 'request-1'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(s3Send).not.toHaveBeenCalled();
  });

  it('deletes the S3 object when document metadata persistence fails and rollback succeeds', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // advisory lock
      .mockResolvedValueOnce({ rows: [] }) // idempotency lookup
      .mockRejectedValueOnce(new Error('database insert failed')) // document insert
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    await expect(service.uploadDocument('bill-1', null, 'MB_SHEET', upload(), user, 'request-1'))
      .rejects.toThrow('database insert failed');
    expect(s3Send).toHaveBeenCalledTimes(2);
    expect(s3Send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
    expect(s3Send.mock.calls[1][0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('retains the S3 object when COMMIT outcome is unknown', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [savedDocument] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error('connection lost during commit'));

    await expect(service.uploadDocument('bill-1', null, 'MB_SHEET', upload(), user, 'request-1'))
      .rejects.toThrow('connection lost during commit');
    expect(s3Send).toHaveBeenCalledTimes(1);
    expect(s3Send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
  });

  it('allows only designated company verifier roles', () => {
    const assertCanVerify = (service as any).assertCanVerify.bind(service);
    expect(() => assertCanVerify({ role: 'HQ_APPROVER' })).not.toThrow();
    expect(() => assertCanVerify({ role: 'COMPANY_ADMIN' })).not.toThrow();
    expect(() => assertCanVerify({ role: 'MANAGEMENT' })).not.toThrow();
    expect(() => assertCanVerify({ role: 'SYSTEM_ADMIN' })).not.toThrow();
    expect(() => assertCanVerify({ role: 'SITE_ENGINEER' })).toThrow();
    expect(() => assertCanVerify({ role: 'PROJECT_MANAGER' })).toThrow();
  });

  it('keeps MANAGEMENT project-scoped while HQ and company admins have company-wide access', () => {
    const assertAccess = (service as any).assertBillRowAccess.bind(service);
    const bill = { company_id: 'company-1', is_assigned: false };

    expect(() => assertAccess(bill, { ...user, role: 'MANAGEMENT' }))
      .toThrow();
    expect(() => assertAccess(bill, { ...user, role: 'HQ_APPROVER' }))
      .not.toThrow();
    expect(() => assertAccess(bill, { ...user, role: 'COMPANY_ADMIN' }))
      .not.toThrow();
    expect(() => assertAccess(bill, { ...user, role: 'SYSTEM_ADMIN', companyId: 'other-company' }))
      .not.toThrow();
  });

  it('does not expose cross-company bill existence through document scope checks', () => {
    const assertAccess = (service as any).assertBillRowAccess.bind(service);
    expect(() => assertAccess(
      { company_id: 'company-2', is_assigned: true },
      user,
    )).toThrow();
  });

});
