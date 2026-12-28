import {
  Injectable,
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { UserRole } from '@epc-billflow/shared';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { UploadFile } from '../../types/declarations';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName = process.env.MINIO_BUCKET || 'epc-documents';

  constructor(private readonly databaseService: DatabaseService) {
    const endpoint = process.env.S3_ENDPOINT;
    const accessKeyId = process.env.MINIO_ROOT_USER;
    const secretAccessKey = process.env.MINIO_ROOT_PASSWORD;
    this.s3Client = new S3Client({
      ...(endpoint ? { endpoint } : {}),
      region: process.env.S3_REGION || 'us-east-1',
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
      forcePathStyle: Boolean(endpoint),
    });
  }

  private async assertBillAccess(
    billId: string,
    user: { userId: string; companyId: string; role: string }
  ) {
    const client = this.databaseService.getPool();
    const result = await client.query(
      `SELECT b.id, b.project_id, p.company_id
       FROM bills b JOIN projects p ON p.id = b.project_id
       WHERE b.id = $1 LIMIT 1`,
      [billId]
    );
    if (result.rows.length === 0) throw new NotFoundException('Bill not found');
    const bill = result.rows[0];
    if (user.role === UserRole.SYSTEM_ADMIN) return true;
    if (bill.company_id !== user.companyId) throw new NotFoundException('Bill not found');
    // HQ Approvers need supporting documents for all bills in their company.
    if (user.role === UserRole.COMPANY_ADMIN || user.role === UserRole.HQ_APPROVER) return true;
    const assignment = await client.query(
      `SELECT 1 FROM project_users WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
      [bill.project_id, user.userId]
    );
    if (assignment.rows.length === 0) throw new NotFoundException('Bill not found');
    return true;
  }

  private async getDocumentBillId(documentId: string): Promise<string> {
    const result = await this.databaseService.getPool().query(
      `SELECT bill_id FROM documents WHERE id = $1 LIMIT 1`, [documentId]
    );
    if (result.rows.length === 0) throw new NotFoundException(`Document ${documentId} not found`);
    return result.rows[0].bill_id;
  }

  /**
   * Magic-byte validation verifying actual binary file header matches declared MIME type
   * per Blueprint FR-DOC-001.
   */
  validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
    if (!buffer || buffer.length < 4) return false;

    // PDF magic bytes: %PDF (0x25 0x50 0x44 0x46)
    if (mimeType === 'application/pdf') {
      return (
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46
      );
    }

    // JPEG magic bytes: 0xFF 0xD8 0xFF
    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    // PNG magic bytes: 0x89 0x50 0x4E 0x47
    if (mimeType === 'image/png') {
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    }

    // ZIP based formats: XLSX, DOCX (PK.. -> 0x50 0x4B 0x03 0x04)
    if (
      mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/zip'
    ) {
      return buffer[0] === 0x50 && buffer[1] === 0x4b;
    }

    // Allow other safe standard files if within size
    return true;
  }

  async uploadDocument(
    billId: string,
    revisionId: string | null,
    documentType: string,
    file: UploadFile,
    user: { userId: string; companyId: string; role: string },
    idempotencyKey?: string
  ) {
    await this.assertBillAccess(billId, user);
    const client = this.databaseService.getPool();
    if (revisionId) {
      const revision = await client.query(
        `SELECT 1 FROM bill_revisions WHERE id = $1 AND bill_id = $2 LIMIT 1`,
        [revisionId, billId]
      );
      if (revision.rows.length === 0) {
        throw new NotFoundException('Revision not found for the supplied bill');
      }
    }
    if (idempotencyKey) {
      const existing = await client.query(
        `SELECT response_body FROM idempotency_keys WHERE key = $1 AND user_id = $2`,
        [idempotencyKey, user.userId]
      );
      if (existing.rows.length > 0) {
        this.logger.log(`Idempotency cache hit on document upload: ${idempotencyKey}`);
        return existing.rows[0].response_body;
      }
    }

    const maxSize = 25 * 1024 * 1024; // 25 MB
    if (file.size > maxSize) {
      throw new BadRequestException(`File size exceeds 25 MB limit (${file.size} bytes)`);
    }

    const isValidMagic = this.validateMagicBytes(file.buffer, file.mimetype);
    if (!isValidMagic) {
      throw new BadRequestException(
        `Magic-byte verification failed: File content does not match MIME type '${file.mimetype}'`
      );
    }

    const timestamp = Date.now();
    const sanitizedFileName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    const storageKey = `bills/${billId}/${timestamp}-${sanitizedFileName}`;

    // Upload to MinIO / S3
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: storageKey,
          Body: file.buffer,
          ContentType: file.mimetype,
        })
      );
    } catch (err) {
      this.logger.error(`S3 document upload failed for bill ${billId}: ${err}`);
      throw new InternalServerErrorException(
        'Document storage is unavailable. The document record was not created.'
      );
    }

    // Store record in database
    const query = `
      INSERT INTO documents (
        bill_id, bill_revision_id, document_type, file_name,
        file_size, mime_type, storage_key, verification_status, uploaded_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', $8)
      RETURNING *
    `;
    const res = await client.query(query, [
      billId,
      revisionId || null,
      documentType,
      file.originalname,
      file.size,
      file.mimetype,
      storageKey,
      user.userId,
    ]);
    const savedDoc = res.rows[0];

    if (idempotencyKey) {
      await client.query(
        `INSERT INTO idempotency_keys (key, user_id, endpoint, response_status, response_body)
         VALUES ($1, $2, '/documents/upload', 201, $3)
         ON CONFLICT (key) DO NOTHING`,
        [idempotencyKey, user.userId, JSON.stringify(savedDoc)]
      );
    }

    return savedDoc;
  }

  async updateVerificationStatus(
    documentId: string,
    verificationStatus: string,
    user: { userId: string; companyId: string; role: string }
  ) {
    const billId = await this.getDocumentBillId(documentId);
    await this.assertBillAccess(billId, user);
    const allowed = ['PENDING', 'VERIFIED', 'INVALID', 'MISSING', 'REQUIRES_REPLACEMENT'];
    if (!allowed.includes(verificationStatus)) {
      throw new BadRequestException(`Invalid verification status: ${verificationStatus}`);
    }
    const client = this.databaseService.getPool();
    const res = await client.query(
      `UPDATE documents
       SET verification_status = $1, verified_by = $2, verified_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [verificationStatus, user.userId, documentId]
    );
    if (res.rows.length === 0) {
      throw new NotFoundException(`Document ${documentId} not found`);
    }
    return res.rows[0];
  }

  async getSignedDownloadUrl(documentId: string, user: { userId: string; companyId: string; role: string }): Promise<string> {
    const billId = await this.getDocumentBillId(documentId);
    await this.assertBillAccess(billId, user);
    const client = this.databaseService.getPool();
    const res = await client.query(`SELECT * FROM documents WHERE id = $1`, [documentId]);
    if (res.rows.length === 0) {
      throw new NotFoundException(`Document ${documentId} not found`);
    }
    const doc = res.rows[0];

    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: doc.storage_key,
      });
      // 5-minute short-lived pre-signed URL per Blueprint Section 10
      return await getSignedUrl(this.s3Client, command, { expiresIn: 300 });
    } catch (err) {
      this.logger.error(`Failed to create signed URL for document ${documentId}: ${err}`);
      throw new InternalServerErrorException('Unable to generate a secure document download URL');
    }
  }

  async listDocumentsForBill(billId: string, user: { userId: string; companyId: string; role: string }) {
    await this.assertBillAccess(billId, user);
    const client = this.databaseService.getPool();
    const res = await client.query(
      `SELECT d.*, u.full_name as uploaded_by_name
       FROM documents d
       JOIN users u ON d.uploaded_by = u.id
       WHERE d.bill_id = $1
       ORDER BY d.created_at DESC`,
      [billId]
    );
    return res.rows;
  }
}
