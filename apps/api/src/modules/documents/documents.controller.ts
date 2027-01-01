import {
  Controller,
  Post,
  Patch,
  Get,
  Param,
  Body,
  Headers,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentsService } from './documents.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TokenPayload } from '../auth/auth.service';
import { UploadFile } from '../../types/declarations';
import { ALLOWED_DOCUMENT_MIME_TYPES, MAX_DOCUMENT_SIZE_BYTES } from './documents.service';

@Controller('documents')
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES, files: 1 },
      fileFilter: (_request, file, callback) => {
        if (!(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
          callback(new BadRequestException(`Unsupported file MIME type: ${file.mimetype}`), false);
          return;
        }
        callback(null, true);
      },
    })
  )
  async uploadFile(
    @Body('billId') billId: string,
    @Body('revisionId') revisionId: string,
    @Body('documentType') documentType: string,
    @Headers('idempotency-key') idempotencyKey?: string,
    @UploadedFile() file?: UploadFile,
    @CurrentUser() user?: TokenPayload
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('File is required');
    }
    if (!billId || !documentType) {
      throw new BadRequestException('billId and documentType are required');
    }
    return this.documentsService.uploadDocument(
      billId,
      revisionId || null,
      documentType,
      file,
      user!,
      idempotencyKey
    );
  }

  @Patch(':id/verification')
  async updateVerification(
    @Param('id') documentId: string,
    @Body('verificationStatus') verificationStatus: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.documentsService.updateVerificationStatus(documentId, verificationStatus, user);
  }

  @Get(':id/signed-url')
  async getSignedUrl(@Param('id') documentId: string, @CurrentUser() user: TokenPayload) {
    const url = await this.documentsService.getSignedDownloadUrl(documentId, user);
    return { downloadUrl: url, expiresInSeconds: 300 };
  }

  @Get('bill/:billId')
  async listForBill(@Param('billId') billId: string, @CurrentUser() user: TokenPayload) {
    return this.documentsService.listDocumentsForBill(billId, user);
  }
}
