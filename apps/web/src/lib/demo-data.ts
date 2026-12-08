import type { BoqItem, Contract, Project } from './api-client';

export interface DemoPaymentRecord {
  id: string;
  amount: number;
  paymentMode: string;
  referenceNo: string;
  paymentDate: string;
  remarks?: string;
}

export interface DemoBillRecord {
  billId: string;
  currentRevisionId: string;
  billNumber: string;
  billType: string;
  status: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  contractId: string;
  contractNo: string;
  createdByName: string;
  creatorId: string;
  revisionNumber: number;
  submittedAt: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  billDate: string;
  workValuePreGst: number;
  outputGstAmount: number;
  grossBillAmount: number;
  totalDeductions: number;
  netPayableAmount: number;
  paidAmount: number;
  ageingDays: number;
  correctionNote?: string;
  items: Array<{
    boqItemId: string;
    itemNo: string;
    description: string;
    unit: string;
    contractRate: number;
    partRatePct: number;
    previousCumulativeQty: number;
    currentQty: number;
    amount: number;
    measurements?: any[];
  }>;
  documents: Array<{
    id: string;
    documentType: string;
    fileName: string;
    fileSize: number;
    verificationStatus: 'PENDING' | 'VERIFIED' | 'REQUIRES_REPLACEMENT' | 'INVALID';
    meta: string;
  }>;
  comments: Array<{
    id: string;
    targetType: string;
    targetLabel: string;
    comment: string;
    author: string;
    createdAt: string;
  }>;
  payments: DemoPaymentRecord[];
}

export const DEMO_PROJECTS: Project[] = [
  {
    id: 'aaaa1111-1111-4111-8111-111111111111',
    name: 'Mumbai Metro Line 4 — Package C02',
    projectCode: 'MMRDA-C02',
  },
  {
    id: 'aaaa2222-2222-4222-8222-222222222222',
    name: 'Delhi PWD — Elevated Flyover Corridor',
    projectCode: 'PWD-DEL-09',
  },
];

export const DEMO_CONTRACTS: Record<string, Contract[]> = {
  'aaaa1111-1111-4111-8111-111111111111': [
    {
      id: 'cccc1111-1111-4111-8111-111111111111',
      name: 'AGR-2024/MMRDA/CIVIL-04 — Viaduct & Pier Civil Works',
      contractNo: 'AGR-2024/MMRDA/CIVIL-04',
    },
    {
      id: 'cccc1112-1111-4111-8111-111111111111',
      name: 'AGR-2024/MMRDA/STN-02 — Elevated Station Finishing',
      contractNo: 'AGR-2024/MMRDA/STN-02',
    },
  ],
  'aaaa2222-2222-4222-8222-222222222222': [
    {
      id: 'cccc2222-2222-4222-8222-222222222222',
      name: 'AGR-2024/PWD/FLY-09 — 6-Lane Flyover Superstructure',
      contractNo: 'AGR-2024/PWD/FLY-09',
    },
  ],
};

export const DEMO_BOQ_ITEMS: BoqItem[] = [
  {
    boqItemId: 'bbbb1111-1111-4111-8111-111111111111',
    itemNo: 'BOQ-01',
    description: 'Earthwork in excavation for pier foundations in all types of soil',
    unit: 'cum',
    contractRate: 250,
    contractQty: 5000,
    previousCumulativeQty: 2400,
    category: 'Earthwork',
  },
  {
    boqItemId: 'bbbb2222-2222-4222-8222-222222222222',
    itemNo: 'BOQ-02',
    description: 'Plain Cement Concrete M15 (1:4:8) leveling course below pile caps',
    unit: 'cum',
    contractRate: 4500,
    contractQty: 800,
    previousCumulativeQty: 320,
    category: 'Concrete',
  },
  {
    boqItemId: 'bbbb3333-3333-4333-8333-333333333333',
    itemNo: 'BOQ-03',
    description: 'RCC M35 Grade Concrete for Pier Shaft & Pier Cap using RMC',
    unit: 'cum',
    contractRate: 7800,
    contractQty: 1500,
    previousCumulativeQty: 610,
    category: 'RCC Works',
  },
  {
    boqItemId: 'bbbb4444-4444-4444-8444-444444444444',
    itemNo: 'BOQ-04',
    description: 'Supply, cutting, bending & fixing TMT Fe-500D reinforcement steel',
    unit: 'MT',
    contractRate: 68500,
    contractQty: 350,
    previousCumulativeQty: 190,
    category: 'Reinforcement',
  },
  {
    boqItemId: 'bbbb5555-5555-4555-8555-555555555555',
    itemNo: 'BOQ-05',
    description: 'First class brick masonry in CM 1:6 for utility chambers & parapet',
    unit: 'cum',
    contractRate: 5400,
    contractQty: 400,
    previousCumulativeQty: 140,
    category: 'Masonry',
  },
];

export const INITIAL_DEMO_BILLS: DemoBillRecord[] = [
  {
    billId: 'bill-q1',
    currentRevisionId: 'rev-q1-0',
    billNumber: 'RA/005',
    billType: 'RA',
    status: 'SUBMITTED',
    projectId: 'aaaa1111-1111-4111-8111-111111111111',
    projectName: 'Mumbai Metro Line 4 — Package C02',
    projectCode: 'MMRDA-C02',
    contractId: 'cccc1111-1111-4111-8111-111111111111',
    contractNo: 'AGR-2024/MMRDA/CIVIL-04',
    createdByName: 'Rajesh Sharma (Site Engineer)',
    creatorId: '11111111-1111-1111-1111-111111111111',
    revisionNumber: 0,
    submittedAt: '2026-11-28T09:15:00Z',
    billingPeriodStart: '2026-11-01',
    billingPeriodEnd: '2026-11-28',
    billDate: '2026-11-28',
    workValuePreGst: 1000000,
    outputGstAmount: 120000,
    grossBillAmount: 1120000,
    totalDeductions: 100000,
    netPayableAmount: 1020000,
    paidAmount: 0,
    ageingDays: 1,
    items: [
      {
        boqItemId: 'bbbb1111-1111-4111-8111-111111111111',
        itemNo: 'BOQ-01',
        description: 'Earthwork in excavation for pier foundations',
        unit: 'cum',
        contractRate: 250,
        partRatePct: 100,
        previousCumulativeQty: 2400,
        currentQty: 2000,
        amount: 500000,
      },
      {
        boqItemId: 'bbbb3333-3333-4333-8333-333333333333',
        itemNo: 'BOQ-03',
        description: 'RCC M35 Grade Concrete for Pier Shaft & Pier Cap',
        unit: 'cum',
        contractRate: 7800,
        partRatePct: 100,
        previousCumulativeQty: 610,
        currentQty: 64.1026,
        amount: 500000,
      },
    ],
    documents: [
      {
        id: 'doc-q1-1',
        documentType: 'MB_SHEET',
        fileName: 'Signed MB Sheet (CH 0+000 to 2+500)',
        fileSize: 2457600,
        verificationStatus: 'VERIFIED',
        meta: 'MIME: application/pdf • Size: 2.4 MB • Magic Bytes: %PDF-1.7',
      },
      {
        id: 'doc-q1-2',
        documentType: 'SITE_PHOTOS',
        fileName: 'Geo-Tagged Site Photo (Pier P12)',
        fileSize: 350208,
        verificationStatus: 'VERIFIED',
        meta: 'Resolution: 1600x1200 • Client Compressed • Exif Geo: 19.0760 N, 72.8777 E',
      },
    ],
    comments: [],
    payments: [],
  },
  {
    billId: 'bill-q2',
    currentRevisionId: 'rev-q2-1',
    billNumber: 'RA/012',
    billType: 'RA',
    status: 'SUBMITTED',
    projectId: 'aaaa2222-2222-4222-8222-222222222222',
    projectName: 'Delhi PWD — Elevated Flyover Corridor',
    projectCode: 'PWD-DEL-09',
    contractId: 'cccc2222-2222-4222-8222-222222222222',
    contractNo: 'AGR-2024/PWD/FLY-09',
    createdByName: 'Karan Mehra (Site Engineer)',
    creatorId: 'user-km-99',
    revisionNumber: 1,
    submittedAt: '2026-11-20T11:00:00Z',
    billingPeriodStart: '2026-11-01',
    billingPeriodEnd: '2026-11-20',
    billDate: '2026-11-20',
    workValuePreGst: 4754901.96,
    outputGstAmount: 570588.24,
    grossBillAmount: 5325490.2,
    totalDeductions: 475490.2,
    netPayableAmount: 4850000,
    paidAmount: 0,
    ageingDays: 9,
    items: [
      {
        boqItemId: 'bbbb4444-4444-4444-8444-444444444444',
        itemNo: 'BOQ-04',
        description: 'TMT Fe-500D reinforcement steel',
        unit: 'MT',
        contractRate: 68500,
        partRatePct: 100,
        previousCumulativeQty: 190,
        currentQty: 69.4146,
        amount: 4754901.96,
      },
    ],
    documents: [
      {
        id: 'doc-q2-1',
        documentType: 'MB_SHEET',
        fileName: 'Flyover_Pier_MB_Rev1.pdf',
        fileSize: 1843200,
        verificationStatus: 'PENDING',
        meta: 'MIME: application/pdf • Size: 1.8 MB • Rev 1 Re-submission',
      },
    ],
    comments: [
      {
        id: 'c-q2-1',
        targetType: 'BOQ_ITEM',
        targetLabel: 'BOQ-04 Steel Reinforcement',
        comment: 'Bar bending schedule verified against approved GFC drawing R3.',
        author: 'Suresh Iyer (Accounts Executive)',
        createdAt: '2026-11-21T10:15:00Z',
      },
    ],
    payments: [],
  },
  {
    billId: 'bill-q3',
    currentRevisionId: 'rev-q3-0',
    billNumber: 'FINAL/001',
    billType: 'FINAL',
    status: 'SUBMITTED',
    projectId: 'aaaa2222-2222-4222-8222-222222222222',
    projectName: 'NHAI — 4-Lane Highway Expansion (NH-48)',
    projectCode: 'NHAI-NH48-02',
    contractId: 'cccc2222-2222-4222-8222-222222222222',
    contractNo: 'AGR-2023/NHAI/HW-02',
    createdByName: 'Sunil Verma (Project Manager)',
    creatorId: 'user-sv-55',
    revisionNumber: 0,
    submittedAt: '2026-11-10T14:20:00Z',
    billingPeriodStart: '2026-10-01',
    billingPeriodEnd: '2026-11-10',
    billDate: '2026-11-10',
    workValuePreGst: 17843137.25,
    outputGstAmount: 2141176.47,
    grossBillAmount: 19984313.72,
    totalDeductions: 1784313.72,
    netPayableAmount: 18200000,
    paidAmount: 0,
    ageingDays: 19,
    items: [
      {
        boqItemId: 'bbbb3333-3333-4333-8333-333333333333',
        itemNo: 'BOQ-03',
        description: 'RCC M35 Grade Concrete Culvert & Approaches',
        unit: 'cum',
        contractRate: 7800,
        partRatePct: 100,
        previousCumulativeQty: 610,
        currentQty: 2287.5817,
        amount: 17843137.25,
      },
    ],
    documents: [
      {
        id: 'doc-q3-1',
        documentType: 'TEST_REPORT',
        fileName: 'NH48_28Day_Cube_Strength_Report.pdf',
        fileSize: 3145728,
        verificationStatus: 'VERIFIED',
        meta: 'MIME: application/pdf • Size: 3.0 MB • NABL Certified Lab',
      },
    ],
    comments: [],
    payments: [],
  },
  {
    billId: 'bill-app-001',
    currentRevisionId: 'rev-app-001-0',
    billNumber: 'RA/003',
    billType: 'RA',
    status: 'PARTIALLY_PAID',
    projectId: 'aaaa1111-1111-4111-8111-111111111111',
    projectName: 'Mumbai Metro Line 4 — Package C02',
    projectCode: 'MMRDA-C02',
    contractId: 'cccc1111-1111-4111-8111-111111111111',
    contractNo: 'AGR-2024/MMRDA/CIVIL-04',
    createdByName: 'Rajesh Sharma (Site Engineer)',
    creatorId: '11111111-1111-1111-1111-111111111111',
    revisionNumber: 0,
    submittedAt: '2026-10-25T09:00:00Z',
    billingPeriodStart: '2026-10-01',
    billingPeriodEnd: '2026-10-25',
    billDate: '2026-10-25',
    workValuePreGst: 2500000,
    outputGstAmount: 300000,
    grossBillAmount: 2800000,
    totalDeductions: 250000,
    netPayableAmount: 2550000,
    paidAmount: 1500000,
    ageingDays: 2,
    items: [
      {
        boqItemId: 'bbbb2222-2222-4222-8222-222222222222',
        itemNo: 'BOQ-02',
        description: 'Plain Cement Concrete M15 (1:4:8)',
        unit: 'cum',
        contractRate: 4500,
        partRatePct: 100,
        previousCumulativeQty: 0,
        currentQty: 555.5556,
        amount: 2500000,
      },
    ],
    documents: [],
    comments: [],
    payments: [
      {
        id: 'pay-1',
        amount: 1500000,
        paymentMode: 'RTGS',
        referenceNo: 'UTR-MMRDA-20261105',
        paymentDate: '2026-11-05',
        remarks: '1st Tranche Treasury Release',
      },
    ],
  },
  {
    billId: 'bill-ret-001',
    currentRevisionId: 'rev-ret-001-1',
    billNumber: 'RA/004',
    billType: 'RA',
    status: 'RETURNED',
    projectId: 'aaaa1111-1111-4111-8111-111111111111',
    projectName: 'Mumbai Metro Line 4 — Package C02',
    projectCode: 'MMRDA-C02',
    contractId: 'cccc1111-1111-4111-8111-111111111111',
    contractNo: 'AGR-2024/MMRDA/CIVIL-04',
    createdByName: 'Rajesh Sharma (Site Engineer)',
    creatorId: '11111111-1111-1111-1111-111111111111',
    revisionNumber: 0,
    submittedAt: '2026-11-28T14:30:00Z',
    billingPeriodStart: '2026-10-26',
    billingPeriodEnd: '2026-11-28',
    billDate: '2026-11-28',
    workValuePreGst: 850000,
    outputGstAmount: 102000,
    grossBillAmount: 952000,
    totalDeductions: 85000,
    netPayableAmount: 867000,
    paidAmount: 0,
    ageingDays: 3,
    correctionNote:
      'Discrepancy in measurement book sheet for Pier P12. Door opening deduction of 1.2m x 2.1m was missing in brick masonry row. Please correct measurements and re-upload cube test certificate.',
    items: [
      {
        boqItemId: 'bbbb5555-5555-4555-8555-555555555555',
        itemNo: 'BOQ-05',
        description: 'First class brick masonry in CM 1:6 for utility chambers & parapet',
        unit: 'cum',
        contractRate: 5400,
        partRatePct: 100,
        previousCumulativeQty: 140,
        currentQty: 157.4074,
        amount: 850000,
        measurements: [
          {
            id: 'meas-ret-1',
            sign: 1,
            description: 'Pier P12 Masonry Wall',
            chainageOrLocation: 'Pier P12 / CH 1+200',
            numberUnits: 1,
            length: 20,
            width: 0.23,
            heightOrDepth: 34.219,
            calculatedQty: 157.4074,
            formulaTemplate: 'L*W*H',
            rowVersion: 1,
          },
        ],
      },
    ],
    documents: [],
    comments: [
      {
        id: 'c1',
        targetType: 'MEASUREMENT',
        targetLabel: 'Pier P12 Masonry (BOQ-05)',
        comment: 'Deduct opening of 1.2m x 2.1m x 0.23m with sign = -1 for window void.',
        author: 'Amitabh Sen (HQ Approver)',
        createdAt: '2026-11-28T14:25:00Z',
      },
      {
        id: 'c2',
        targetType: 'DOCUMENT',
        targetLabel: 'Quality Control Report',
        comment: '7-day strength cube test report missing signature of QA site in-charge.',
        author: 'Suresh Iyer (Accounts Executive)',
        createdAt: '2026-11-28T14:28:00Z',
      },
    ],
    payments: [],
  },
];

const DEMO_STORAGE_KEY = 'epc_billflow_demo_bills_v1';

export function getDemoBills(): DemoBillRecord[] {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage parse failure
  }
  return INITIAL_DEMO_BILLS;
}

export function saveDemoBills(bills: DemoBillRecord[]): void {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(bills));
  } catch {
    // ignore storage failure
  }
}

export function upsertDemoBill(bill: DemoBillRecord): DemoBillRecord[] {
  const bills = getDemoBills();
  const idx = bills.findIndex((b) => b.billId === bill.billId);
  const next = idx >= 0 ? bills.map((b, i) => (i === idx ? bill : b)) : [bill, ...bills];
  saveDemoBills(next);
  return next;
}
