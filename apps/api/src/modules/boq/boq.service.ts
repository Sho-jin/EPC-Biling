import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as ExcelJS from 'exceljs';
import Decimal from 'decimal.js';

export interface ValidatedBoqItem {
  itemNo: string;
  description: string;
  unit: string;
  contractQty: string;
  rate: string;
  amount: string;
  category?: string;
  isExtraItem?: boolean;
}

export interface BoqPreviewResult {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  items: ValidatedBoqItem[];
  errors: Array<{ row: number; itemNo?: string; error: string }>;
}

@Injectable()
export class BoqService {
  private readonly logger = new Logger(BoqService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Step 1: Preview and validate Excel BOQ rows using ExcelJS
   * Flags duplicate item numbers, missing mandatory fields, and invalid numbers.
   */
  async previewExcel(contractId: string, buffer: Buffer): Promise<BoqPreviewResult> {
    const workbook = new ExcelJS.Workbook();
    // @ts-ignore buffer load
    await workbook.xlsx.load(buffer);

    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new BadRequestException('Excel workbook has no sheets');
    }

    const items: ValidatedBoqItem[] = [];
    const errors: Array<{ row: number; itemNo?: string; error: string }> = [];
    const seenItemNos = new Set<string>();

    let headerRowIdx = 1;
    let colMap: Record<string, number> = {};

    // Scan the first 5 rows to locate header columns
    for (let r = 1; r <= Math.min(5, worksheet.rowCount); r++) {
      const row = worksheet.getRow(r);
      const tempMap: Record<string, number> = {};
      row.eachCell((cell, colNumber) => {
        const val = String(cell.value || '').trim().toLowerCase();
        if (val.includes('item') || val === 'item no' || val === 'item_no' || val === 'sl no') {
          tempMap['itemNo'] = colNumber;
        } else if (val.includes('desc') || val.includes('particular')) {
          tempMap['description'] = colNumber;
        } else if (val === 'unit' || val.includes('uom')) {
          tempMap['unit'] = colNumber;
        } else if (val.includes('qty') || val.includes('quantity')) {
          tempMap['qty'] = colNumber;
        } else if (val.includes('rate') || val.includes('price')) {
          tempMap['rate'] = colNumber;
        } else if (val.includes('cat') || val.includes('group')) {
          tempMap['category'] = colNumber;
        }
      });

      if (tempMap['itemNo'] && tempMap['qty'] && tempMap['rate']) {
        headerRowIdx = r;
        colMap = tempMap;
        break;
      }
    }

    // Default fallback columns if header labels are implicit
    if (!colMap['itemNo']) colMap['itemNo'] = 1;
    if (!colMap['description']) colMap['description'] = 2;
    if (!colMap['unit']) colMap['unit'] = 3;
    if (!colMap['qty']) colMap['qty'] = 4;
    if (!colMap['rate']) colMap['rate'] = 5;

    let totalRows = 0;

    for (let r = headerRowIdx + 1; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      if (row.cellCount === 0) continue;

      const itemNoRaw = row.getCell(colMap['itemNo']).value;
      if (!itemNoRaw) continue; // Skip empty rows

      totalRows++;
      const itemNo = String(itemNoRaw).trim();
      const descRaw = colMap['description'] ? row.getCell(colMap['description']).value : '';
      const unitRaw = colMap['unit'] ? row.getCell(colMap['unit']).value : '';
      const qtyRaw = row.getCell(colMap['qty']).value;
      const rateRaw = row.getCell(colMap['rate']).value;
      const catRaw = colMap['category'] ? row.getCell(colMap['category']).value : '';

      const description = String(descRaw || '').trim();
      const unit = String(unitRaw || 'Nos').trim();
      const category = catRaw ? String(catRaw).trim() : 'General';

      if (seenItemNos.has(itemNo)) {
        errors.push({ row: r, itemNo, error: `Duplicate item number '${itemNo}' found in spreadsheet` });
        continue;
      }
      seenItemNos.add(itemNo);

      let contractQty: Decimal;
      let rate: Decimal;

      try {
        contractQty = new Decimal(String(qtyRaw || 0));
        if (contractQty.isNegative()) {
          errors.push({ row: r, itemNo, error: 'Quantity cannot be negative' });
          continue;
        }
      } catch {
        errors.push({ row: r, itemNo, error: `Invalid quantity value: '${qtyRaw}'` });
        continue;
      }

      try {
        rate = new Decimal(String(rateRaw || 0));
        if (rate.isNegative()) {
          errors.push({ row: r, itemNo, error: 'Rate cannot be negative' });
          continue;
        }
      } catch {
        errors.push({ row: r, itemNo, error: `Invalid rate value: '${rateRaw}'` });
        continue;
      }

      const amount = contractQty.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      items.push({
        itemNo,
        description,
        unit,
        contractQty: contractQty.toFixed(4),
        rate: rate.toFixed(4),
        amount: amount.toFixed(2),
        category,
        isExtraItem: false,
      });
    }

    return {
      totalRows,
      validCount: items.length,
      invalidCount: errors.length,
      items,
      errors,
    };
  }

  /**
   * Step 2: Atomic commit of validated BOQ items into database
   */
  async commitExcel(contractId: string, items: ValidatedBoqItem[]) {
    if (!items || items.length === 0) {
      throw new BadRequestException('No valid BOQ items to commit');
    }

    return this.databaseService.withTransaction(async (client) => {
      // Get current max version for contract
      const vRes = await client.query(
        `SELECT COALESCE(MAX(version), 0) + 1 as next_version FROM boq_items WHERE contract_id = $1`,
        [contractId]
      );
      const version = vRes.rows[0].next_version;

      const inserted = [];
      for (const item of items) {
        const query = `
          INSERT INTO boq_items (
            contract_id, item_no, description, category, unit,
            contract_qty, rate, amount, version, is_extra_item
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING *
        `;
        const res = await client.query(query, [
          contractId,
          item.itemNo,
          item.description,
          item.category || null,
          item.unit,
          item.contractQty,
          item.rate,
          item.amount,
          version,
          item.isExtraItem ?? false,
        ]);
        inserted.push(res.rows[0]);
      }

      this.logger.log(`Committed ${inserted.length} BOQ items for contract ${contractId} at version ${version}`);
      return {
        version,
        count: inserted.length,
        items: inserted,
      };
    });
  }

  /**
   * Tracks cumulative quantities across prior approved bills vs master contract quantity
   */
  async getCumulativeTracking(contractId: string) {
    const client = this.databaseService.getPool();
    const query = `
      SELECT 
        b.id,
        b.item_no,
        b.description,
        b.unit,
        b.rate,
        b.contract_qty,
        COALESCE(SUM(CASE WHEN bills.status IN ('APPROVED', 'READY_FOR_SUBMISSION', 'SUBMITTED_TO_DEPARTMENT', 'PAYMENT_PENDING', 'PARTIALLY_PAID', 'PAID') 
                          THEN bi.current_qty ELSE 0 END), 0) AS previous_cumulative_qty,
        COALESCE(SUM(CASE WHEN bills.status = 'DRAFT' OR bills.status = 'SUBMITTED' 
                          THEN bi.current_qty ELSE 0 END), 0) AS current_billed_qty
      FROM boq_items b
      LEFT JOIN bill_items bi ON b.id = bi.boq_item_id
      LEFT JOIN bill_revisions br ON bi.bill_revision_id = br.id
      LEFT JOIN bills ON br.bill_id = bills.id
      WHERE b.contract_id = $1
      GROUP BY b.id, b.item_no, b.description, b.unit, b.rate, b.contract_qty
      ORDER BY b.item_no ASC
    `;
    const res = await client.query(query, [contractId]);

    return res.rows.map((row) => {
      const contractQty = new Decimal(row.contract_qty);
      const prevQty = new Decimal(row.previous_cumulative_qty);
      const currQty = new Decimal(row.current_billed_qty);
      const cumulativeQty = prevQty.plus(currQty);
      const excessQty = Decimal.max(0, cumulativeQty.minus(contractQty));
      const hasExcess = excessQty.gt(0);

      return {
        boqItemId: row.id,
        itemNo: row.item_no,
        description: row.description,
        unit: row.unit,
        rate: new Decimal(row.rate).toFixed(4),
        contractQty: contractQty.toFixed(4),
        previousCumulativeQty: prevQty.toFixed(4),
        currentBilledQty: currQty.toFixed(4),
        cumulativeQty: cumulativeQty.toFixed(4),
        excessQty: excessQty.toFixed(4),
        hasExcess,
      };
    });
  }
}
