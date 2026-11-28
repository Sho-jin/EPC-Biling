import React, { useState } from 'react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { CheckSquare, Eye } from 'lucide-react';
import { SplitPaneReviewModal } from './SplitPaneReviewModal';

export interface QueueItem {
  billId: string;
  billNumber: string;
  billType: string;
  projectName: string;
  projectCode: string;
  contractNo: string;
  createdByName: string;
  creatorId: string;
  revisionNumber: number;
  submittedAt: string;
  netPayableAmount: number;
  ageingDays: number;
}

const MOCK_QUEUE_ITEMS: QueueItem[] = [
  {
    billId: 'bill-q1',
    billNumber: 'RA/005',
    billType: 'RA',
    projectName: 'Mumbai Metro Line 4 — Package C02',
    projectCode: 'MMRDA-C02',
    contractNo: 'AGR-2024/MMRDA/CIVIL-04',
    createdByName: 'Rajesh Sharma (Site Engineer)',
    creatorId: '11111111-1111-1111-1111-111111111111',
    revisionNumber: 0,
    submittedAt: '2026-11-28T09:15:00Z',
    netPayableAmount: 1020000.0,
    ageingDays: 1,
  },
  {
    billId: 'bill-q2',
    billNumber: 'RA/012',
    billType: 'RA',
    projectName: 'Delhi PWD — Elevated Flyover Corridor',
    projectCode: 'PWD-DEL-09',
    contractNo: 'AGR-2024/PWD/FLY-09',
    createdByName: 'Karan Mehra (Site Engineer)',
    creatorId: 'user-km-99',
    revisionNumber: 1,
    submittedAt: '2026-11-20T11:00:00Z',
    netPayableAmount: 4850000.0,
    ageingDays: 9,
  },
  {
    billId: 'bill-q3',
    billNumber: 'FINAL/001',
    billType: 'FINAL',
    projectName: 'NHAI — 4-Lane Highway Expansion (NH-48)',
    projectCode: 'NHAI-NH48-02',
    contractNo: 'AGR-2023/NHAI/HW-02',
    createdByName: 'Sunil Verma (Project Manager)',
    creatorId: 'user-sv-55',
    revisionNumber: 0,
    submittedAt: '2026-11-10T14:20:00Z',
    netPayableAmount: 18200000.0,
    ageingDays: 19,
  },
];

export const ApprovalQueueView: React.FC = () => {
  const [selectedBill, setSelectedBill] = useState<QueueItem | null>(null);
  const [ageingFilter, setAgeingFilter] = useState('ALL');

  const getAgeingBadge = (days: number) => {
    if (days <= 7) return <Badge variant="success">0–7 Days ({days}d)</Badge>;
    if (days <= 15) return <Badge variant="warning">8–15 Days ({days}d)</Badge>;
    if (days <= 30) return <Badge variant="danger">16–30 Days ({days}d)</Badge>;
    return <Badge variant="danger">30+ Days Critical ({days}d)</Badge>;
  };

  const filteredQueue = MOCK_QUEUE_ITEMS.filter((item) => {
    if (ageingFilter === '0-7') return item.ageingDays <= 7;
    if (ageingFilter === '8-15') return item.ageingDays > 7 && item.ageingDays <= 15;
    if (ageingFilter === '16-30') return item.ageingDays > 15 && item.ageingDays <= 30;
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
            <CheckSquare className="h-5 w-5 text-blue-600" />
            <span>HQ Verification & Approval Queue</span>
          </h2>
          <p className="text-xs text-slate-500">
            Split-pane document review, item-level review comments, and formal approval authority.
          </p>
        </div>

        {/* Ageing Filter Tabs */}
        <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-lg text-xs">
          <button
            onClick={() => setAgeingFilter('ALL')}
            className={`px-2.5 py-1 rounded font-medium ${
              ageingFilter === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All Ageing
          </button>
          <button
            onClick={() => setAgeingFilter('0-7')}
            className={`px-2.5 py-1 rounded font-medium ${
              ageingFilter === '0-7' ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'
            }`}
          >
            0–7 Days
          </button>
          <button
            onClick={() => setAgeingFilter('8-15')}
            className={`px-2.5 py-1 rounded font-medium ${
              ageingFilter === '8-15' ? 'bg-white text-amber-800 shadow-sm' : 'text-slate-600'
            }`}
          >
            8–15 Days
          </button>
          <button
            onClick={() => setAgeingFilter('16-30')}
            className={`px-2.5 py-1 rounded font-medium ${
              ageingFilter === '16-30' ? 'bg-white text-rose-800 shadow-sm' : 'text-slate-600'
            }`}
          >
            16–30 Days
          </button>
        </div>
      </div>

      {/* Queue Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
            <tr>
              <th className="py-3 px-4">Bill Number</th>
              <th className="py-3 px-3">Project & Contract</th>
              <th className="py-3 px-3">Submitted By</th>
              <th className="py-3 px-3">Ageing Bucket</th>
              <th className="py-3 px-4 text-right">Net Payable (₹)</th>
              <th className="py-3 px-4 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredQueue.map((item) => (
              <tr key={item.billId} className="hover:bg-slate-50/80 transition-colors">
                <td className="py-3 px-4">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                      {item.billNumber}
                    </span>
                    <Badge variant="info">Rev {item.revisionNumber}</Badge>
                  </div>
                </td>
                <td className="py-3 px-3">
                  <div className="font-medium text-slate-800">{item.projectName}</div>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">{item.contractNo}</div>
                </td>
                <td className="py-3 px-3">
                  <div className="text-slate-800 font-medium">{item.createdByName}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {new Date(item.submittedAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </td>
                <td className="py-3 px-3">{getAgeingBadge(item.ageingDays)}</td>
                <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 text-sm">
                  ₹{item.netPayableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </td>
                <td className="py-3 px-4 text-center">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedBill(item)}
                    className="text-xs flex items-center space-x-1 mx-auto"
                  >
                    <Eye className="h-3.5 w-3.5 text-blue-600" />
                    <span>Review Bill</span>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedBill && (
        <SplitPaneReviewModal bill={selectedBill} onClose={() => setSelectedBill(null)} />
      )}
    </div>
  );
};
