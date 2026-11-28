import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { BillType } from '@epc-billflow/shared';

export interface NextBillNumberResult {
  sequenceNumber: number;
  formattedBillNumber: string;
}

@Injectable()
export class BillSequencesService {
  private readonly logger = new Logger(BillSequencesService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Concurrency-safe atomic generation of sequential bill number.
   * Acquires a row-level lock using SELECT ... FOR UPDATE to eliminate duplicate numbering
   * even under high concurrency or retry loops.
   */
  async acquireNextBillNumber(
    projectId: string,
    contractId: string,
    billType: BillType | string,
    prefixOverride?: string
  ): Promise<NextBillNumberResult> {
    return this.databaseService.withTransaction(async (client) => {
      // 1. Ensure the sequence counter row exists
      await client.query(
        `INSERT INTO bill_sequences (project_id, contract_id, bill_type, last_number)
         VALUES ($1, $2, $3, 0)
         ON CONFLICT (project_id, contract_id, bill_type) DO NOTHING`,
        [projectId, contractId, billType]
      );

      // 2. Lock the specific sequence row exclusively for the duration of the transaction
      const selectResult = await client.query(
        `SELECT last_number
         FROM bill_sequences
         WHERE project_id = $1 AND contract_id = $2 AND bill_type = $3
         FOR UPDATE`,
        [projectId, contractId, billType]
      );

      const currentNumber = selectResult.rows[0]?.last_number ?? 0;
      const nextNumber = currentNumber + 1;

      // 3. Increment the locked sequence
      await client.query(
        `UPDATE bill_sequences
         SET last_number = $1
         WHERE project_id = $2 AND contract_id = $3 AND bill_type = $4`,
        [nextNumber, projectId, contractId, billType]
      );

      // 4. Format sequential bill number, e.g. "RA/001" or "FINAL/001"
      const prefix = prefixOverride || billType.toUpperCase();
      const paddedNumber = String(nextNumber).padStart(3, '0');
      const formattedBillNumber = `${prefix}/${paddedNumber}`;

      this.logger.log(
        `Allocated sequential bill number: ${formattedBillNumber} (Contract: ${contractId}, Sequence: ${nextNumber})`
      );

      return {
        sequenceNumber: nextNumber,
        formattedBillNumber,
      };
    });
  }
}
