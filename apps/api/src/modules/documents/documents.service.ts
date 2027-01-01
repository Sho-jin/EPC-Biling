import {
  Injectable,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { UserRole } from '@epc-billflow/shared';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { UploadFile } from '../../types/declarations';
import { createHash, randomUUID } from 'crypto';
import { NotificationsService } from '../notifications/notifications.service';

export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

const ALLOWED_DOCUMENT_TYPES = new Set([
  'MB_SHEET',
  'SITE_PHOTOS',
  'TEST_REPORT',
  'ROYALTY_CLEARANCE',
  'LABOUR_CESS_DEC',
]);

const EXTENSION_BY_MIME: Record<(typeof ALLOWED_DOCUMENT_MIME_TYPES)[number], string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
};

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

  private assertBillRowAccess(
    bill: { company_id: string; is_assigned: boolean },
    user: { userId: string; companyId: string; role: string },
  ): void {
    if (user.role === UserRole.SYSTEM_ADMIN) return;

    if (bill.company_id !== user.companyId) {
      throw new NotFoundException('Bill not found');
    }

    // Company administrators and HQ approvers have company-wide access.
    // All other company roles, including MANAGEMENT, remain project-scoped.
    if (
      user.role === UserRole.COMPANY_ADMIN ||
      user.role === UserRole.HQ_APPROVER
    ) {
      return;
    }

    if (!bill.is_assigned) {
      throw new NotFoundException('Bill not found');
    }
  }

  private async assertBillAccess(
    billId: string,
    user: { userId: string; companyId: string; role: string },
  ): Promise<void> {
    const result = await this.databaseService.getPool().query(
      `SELECT b.id, b.project_id, p.company_id,
              EXISTS (
                SELECT 1
                FROM project_users pu
                WHERE pu.project_id = b.project_id AND pu.user_id = $2
              ) AS is_assigned
       FROM bills b
       JOIN projects p ON p.id = b.project_id
       WHERE b.id = $1
       LIMIT 1`,
      [billId, user.userId],
    );

    if (result.rows.length === 0) throw new NotFoundException('Bill not found');
    this.assertBillRowAccess(result.rows[0], user);
  }

  private assertCanVerify(user: { role: string }): void {
    const verifierRoles = [
      UserRole.SYSTEM_ADMIN,
      UserRole.HQ_APPROVER,
      UserRole.COMPANY_ADMIN,
      UserRole.MANAGEMENT,
    ];

    if (!verifierRoles.includes(user.role as UserRole)) {
      // Do not disclose whether a guessed document ID exists to an unauthorized user.
      throw new NotFoundException('Document not found');
    }
  }

  private async getAuthorizedDocument(
    documentId: string,
    user: { userId: string; companyId: string; role: string },
    lockForUpdate = false,
  ): Promise<any> {
    const result = await this.databaseService.getPool().query(
      `SELECT d.*,
              b.project_id,
              p.company_id,
              EXISTS (
                SELECT 1
                FROM project_users pu
                WHERE pu.project_id = b.project_id AND pu.user_id = $2
              ) AS is_assigned
       FROM documents d
       JOIN bills b ON b.id = d.bill_id
       JOIN projects p ON p.id = b.project_id
       WHERE d.id = $1
       ${lockForUpdate ? 'FOR UPDATE OF d' : ''}`,
      [documentId, user.userId],
    );

    if (result.rows.length === 0) throw new NotFoundException('Document not found');
    const document = result.rows[0];
    this.assertBillRowAccess(document, user);
    return document;
  }

  /**
   * Magic-byte validation verifying actual binary file header matches declared MIME type
   * per Blueprint FR-DOC-001.
   */
  validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
    if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false;

    if (mimeType === 'application/pdf') {
      return buffer.subarray(0, 5).equals(Buffer.from('%PDF-'));
    }

    if (mimeType === 'image/jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    if (mimeType === 'image/png') {
      return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }

    // DOCX and XLSX are ZIP containers. Check both the ZIP signature and
    // format-specific package entries; a generic ZIP file is not accepted.
    const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
    if (!isZip) return false;

    const hasContentTypes = buffer.includes(Buffer.from('[Content_Types].xml'));
    if (!hasContentTypes) return false;

    if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      return buffer.includes(Buffer.from('word/document.xml'));
    }

    if (mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
      return buffer.includes(Buffer.from('xl/workbook.xml'));
    }

    return false;
  }

  private async validateUpload(file: UploadFile, documentType: string): Promise<string> {
    if (!ALLOWED_DOCUMENT_TYPES.has(documentType)) {
      throw new BadRequestException(`Unsupported document type: ${documentType}`);
    }
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new BadRequestException('A non-empty file is required');
    }
    if (file.buffer.length > MAX_DOCUMENT_SIZE_BYTES || file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException(`File size exceeds ${MAX_DOCUMENT_SIZE_BYTES} byte limit`);
    }
    if (file.size !== file.buffer.length) {
      throw new BadRequestException('Uploaded file size does not match its content');
    }
    if (!(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      throw new BadRequestException(`Unsupported file MIME type: ${file.mimetype}`);
    }

    const mime = file.mimetype as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number];
    const originalName = file.originalname || '';
    const extension = originalName.slice(originalName.lastIndexOf('.')).toLowerCase();
    if (!EXTENSION_BY_MIME[mime].includes(extension)) {
      throw new BadRequestException('File extension does not match the declared file type');
    }
    if (!this.validateMagicBytes(file.buffer, mime)) {
      throw new BadRequestException('File content does not match the declared file type');
    }
    return originalName;
  }

  private buildUploadFingerprint(
    billId: string,
    revisionId: string | null,
    documentType: string,
    file: UploadFile,
  ): string {
    const fileHash = createHash('sha256').update(file.buffer).digest('hex');
    const request = JSON.stringify({
      billId,
      revisionId: revisionId || null,
      documentType,
      fileName: file.originalname,
      mimeType: file.mimetype,
      fileSize: file.size,
      fileHash,
    });
    return createHash('sha256').update(request).digest('hex');
  }

  private buildStorageKey(
    billId: string,
    userId: string,
    idempotencyKey?: string,
  ): string {
    if (idempotencyKey) {
      const stableKey = createHash('sha256')
        .update(`${userId}:${idempotencyKey}`)
        .digest('hex');
      return `bills/${billId}/uploads/${stableKey}`;
    }
    return `bills/${billId}/uploads/${randomUUID()}`;
  }

  async uploadDocument(
    billId: string,
    revisionId: string | null,
    documentType: string,
    file: UploadFile,
    user: { userId: string; companyId: string; role: string },
    idempotencyKey?: string
  ) {
    const originalFileName = await this.validateUpload(file, documentType);
    await this.assertBillAccess(billId, user);

    const normalizedKey = idempotencyKey?.trim();
    if (idempotencyKey !== undefined && (!normalizedKey || normalizedKey.length > 128)) {
      throw new BadRequestException('Idempotency-Key must contain 1 to 128 non-whitespace characters');
    }

    const pool = this.databaseService.getPool();
    if (revisionId) {
      const revision = await pool.query(
        `SELECT 1 FROM bill_revisions WHERE id = $1 AND bill_id = $2 LIMIT 1`,
        [revisionId, billId]
      );
      if (revision.rows.length === 0) {
        throw new NotFoundException('Revision not found for the supplied bill');
      }
    }

    const requestFingerprint = this.buildUploadFingerprint(
      billId,
      revisionId || null,
      documentType,
      file,
    );
    const storageKey = this.buildStorageKey(billId, user.userId, normalizedKey);
    const sanitizedFileName = originalFileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(-180);
    const finalStorageKey = normalizedKey
      ? storageKey
      : `${storageKey}-${sanitizedFileName}`;

    const client = await pool.connect();
    let objectUploaded = false;
    let transactionStarted = false;
    let commitAttempted = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;

      if (normalizedKey) {
        // The advisory lock serializes all requests using this key, including
        // requests that arrive before the first request has inserted its row.
        await client.query(
          `SELECT pg_advisory_xact_lock(hashtext('documents-upload'), hashtext($1))`,
          [normalizedKey]
        );

        const existing = await client.query(
          `SELECT user_id, endpoint, response_body
           FROM idempotency_keys
           WHERE key = $1
           FOR UPDATE`,
          [normalizedKey]
        );

        if (existing.rows.length > 0) {
          const record = existing.rows[0];
          if (record.user_id !== user.userId || record.endpoint !== '/documents/upload') {
            throw new ConflictException('Idempotency-Key has already been used for another request');
          }
          const cached = record.response_body;
          if (!cached || cached.requestFingerprint !== requestFingerprint || !cached.document) {
            throw new ConflictException(
              'Idempotency-Key was already used with different upload details. Use a new key.'
            );
          }
          await client.query('COMMIT');
          transactionStarted = false;
          return cached.document;
        }
      }

      try {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.bucketName,
            Key: finalStorageKey,
            Body: file.buffer,
            ContentType: file.mimetype,
            Metadata: {
              'bill-id': billId,
              'uploaded-by': user.userId,
              'request-fingerprint': requestFingerprint,
            },
          })
        );
        objectUploaded = true;
      } catch (err) {
        this.logger.error(`S3 document upload failed for bill ${billId}: ${err}`);
        throw new InternalServerErrorException(
          'Document storage is unavailable. The document record was not created.'
        );
      }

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
        originalFileName,
        file.size,
        file.mimetype,
        finalStorageKey,
        user.userId,
      ]);
      const savedDoc = res.rows[0];
      if (!savedDoc) {
        throw new InternalServerErrorException('Document metadata could not be persisted');
      }

      if (normalizedKey) {
        await client.query(
          `INSERT INTO idempotency_keys
             (key, user_id, endpoint, response_status, response_body)
           VALUES ($1, $2, '/documents/upload', 201, $3::jsonb)`,
          [normalizedKey, user.userId, JSON.stringify({
            requestFingerprint,
            document: savedDoc,
          })]
        );
      }

      // A failed COMMIT has an ambiguous outcome: the server may have committed
      // even if the acknowledgement was lost. Keep the object in that case.
      commitAttempted = true;
      await client.query('COMMIT');
      transactionStarted = false;
      return savedDoc;
    } catch (err) {
      let rollbackConfirmed = false;
      if (transactionStarted && !commitAttempted) {
        try {
          await client.query('ROLLBACK');
          rollbackConfirmed = true;
        } catch (rollbackError) {
          this.logger.error(
            `Document upload rollback failed for storage key ${finalStorageKey}: ${rollbackError}`
          );
        }
      }

      if (objectUploaded && rollbackConfirmed) {
        try {
          await this.s3Client.send(
            new DeleteObjectCommand({ Bucket: this.bucketName, Key: finalStorageKey })
          );
          objectUploaded = false;
        } catch (cleanupError) {
          this.logger.error(
            `ORPHANED_DOCUMENT_OBJECT storageKey=${finalStorageKey} billId=${billId}: ${cleanupError}`
          );
        }
      } else if (objectUploaded && commitAttempted) {
        this.logger.error(
          `DOCUMENT_COMMIT_OUTCOME_UNKNOWN storageKey=${finalStorageKey} billId=${billId}; object retained for reconciliation`
        );
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async updateVerificationStatus(
    documentId: string,
    verificationStatus: string,
    user: { userId: string; companyId: string; role: string },
  ) {
    this.assertCanVerify(user);

    // PENDING is the initial state only. Reviewers may verify or record a
    // concrete rejection/follow-up outcome, but cannot reset a reviewed file.
    const allowed = ['VERIFIED', 'INVALID', 'MISSING', 'REQUIRES_REPLACEMENT'];
    if (!allowed.includes(verificationStatus)) {
      throw new BadRequestException(`Invalid verification status: ${verificationStatus}`);
    }

    const client = await this.databaseService.getPool().connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT d.*,
                b.project_id,
                p.company_id,
                EXISTS (
                  SELECT 1 FROM project_users pu
                  WHERE pu.project_id = b.project_id AND pu.user_id = $2
                ) AS is_assigned
         FROM documents d
         JOIN bills b ON b.id = d.bill_id
         JOIN projects p ON p.id = b.project_id
         WHERE d.id = $1
         FOR UPDATE OF d`,
        [documentId, user.userId],
      );

      if (result.rows.length === 0) throw new NotFoundException('Document not found');
      const document = result.rows[0];
      this.assertBillRowAccess(document, user);

      const updated = await client.query(
        `UPDATE documents
         SET verification_status = $1, verified_by = $2, verified_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [verificationStatus, user.userId, documentId],
      );

      await client.query(
        `INSERT INTO audit_logs
           (table_name, record_id, action, old_values, new_values, user_id)
         VALUES ('documents', $1, 'UPDATE', $2::jsonb, $3::jsonb, $4)`,
        [
          documentId,
          JSON.stringify({ verification_status: document.verification_status }),
          JSON.stringify({ verification_status: verificationStatus }),
          user.userId,
        ],
      );
      await NotificationsService.enqueueInTransaction(client as any, {
        companyId: document.company_id, projectId: document.project_id, actorUserId: user.userId,
        eventType: 'DOCUMENT_VERIFICATION_COMPLETED', entityType: 'DOCUMENT', entityId: document.id,
        dedupeKey: `DOCUMENT_VERIFICATION_COMPLETED:${document.id}:${verificationStatus}`,
        title: `Document ${verificationStatus.toLowerCase().replace(/_/g, ' ')}`,
        message: `${document.file_name} was marked ${verificationStatus.toLowerCase().replace(/_/g, ' ')}.`,
        actionUrl: `/bills/${document.bill_id}?tab=documents`,
        includeCreator: true, creatorUserId: document.uploaded_by,
      });

      await client.query('COMMIT');
      return updated.rows[0];
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        this.logger.error(`Document verification rollback failed for ${documentId}: ${rollbackError}`);
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async getSignedDownloadUrl(
    documentId: string,
    user: { userId: string; companyId: string; role: string },
  ): Promise<string> {
    // Document and parent-bill authorization are evaluated in one joined query.
    const doc = await this.getAuthorizedDocument(documentId, user);
    const safeFileName = String(doc.file_name || 'document')
      .replace(/[\\r\\n"]/g, '_')
      .slice(0, 180);

    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: doc.storage_key,
        ResponseContentType: doc.mime_type,
        ResponseContentDisposition: `attachment; filename="${safeFileName}"`,
        ResponseCacheControl: 'private, no-store, max-age=0',
      });
      // Private object; short-lived URL. Never expose the bucket/object key directly.
      return await getSignedUrl(this.s3Client, command, { expiresIn: 300 });
    } catch (err) {
      this.logger.error(`Failed to create signed URL for document ${documentId}: ${err}`);
      throw new InternalServerErrorException('Unable to generate a secure document download URL');
    }
  }

  async listDocumentsForBill(
    billId: string,
    user: { userId: string; companyId: string; role: string },
  ) {
    await this.assertBillAccess(billId, user);
    const result = await this.databaseService.getPool().query(
      `SELECT d.*, u.full_name AS uploaded_by_name
       FROM documents d
       JOIN users u ON d.uploaded_by = u.id
       WHERE d.bill_id = $1
       ORDER BY d.created_at DESC`,
      [billId],
    );
    return result.rows;
  }
}
