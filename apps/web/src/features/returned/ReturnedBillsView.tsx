import React from 'react';
import { RotateCcw, MessageSquare } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';

interface ReturnedBillsProps {
  onStartRevision: (bill: any) => void;
}

// Mock returned bill data from HQ queue
const MOCK_RETURNED_BILLS = [
  {
    billId: 'bill-ret-001',
    billNumber: 'RA/004',
    billType: 'RA',
    projectName: 'Mumbai Metro Line 4 (MMRDA Package C02)',
    contractNo: 'AGR-2024/MMRDA/CIVIL-04',
    revisionNumber: 0,
    returnedAt: '2026-11-28T14:30:00Z',
    returnedBy: 'Amitabh Sen (HQ Approver)',
    correctionNote:
      'Discrepancy in measurement book sheet for Pier P12. Door opening deduction of 1.2m x 2.1m was missing in brick masonry row. Please correct measurements and re-upload cube test certificate.',
    comments: [
      {
        id: 'c1',
        targetType: 'MEASUREMENT',
        targetLabel: 'Pier P12 Masonry (BOQ-05)',
        comment: 'Deduct opening of 1.2m x 2.1m x 0.23m with sign = -1 for window void.',
        author: 'Amitabh Sen (HQ Approver)',
      },
      {
        id: 'c2',
        targetType: 'DOCUMENT',
        targetLabel: 'Quality Control Report',
        comment: '7-day strength cube test report missing signature of QA site in-charge.',
        author: 'Suresh Iyer (Accounts Executive)',
      },
    ],
  },
];

export const ReturnedBillsView: React.FC<ReturnedBillsProps> = ({ onStartRevision }) => {
  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
          <RotateCcw className="h-5 w-5 text-amber-600" />
          <span>Returned Bills Action Queue</span>
        </h2>
        <p className="text-xs text-slate-500">
          Bills returned by HQ with required field corrections. Review granular comments and generate editable Revision N+1.
        </p>
      </div>

      <div className="space-y-4">
        {MOCK_RETURNED_BILLS.map((b) => (
          <div key={b.billId} className="bg-white rounded-xl border border-amber-200 shadow-sm overflow-hidden">
            <div className="bg-amber-50/70 px-5 py-3 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5">
                <span className="font-mono font-bold text-sm bg-white border border-amber-300 text-amber-900 px-2.5 py-0.5 rounded shadow-sm">
                  {b.billNumber}
                </span>
                <Badge variant="warning">Revision {b.revisionNumber} Returned</Badge>
                <span className="text-xs text-slate-600 font-medium">{b.projectName}</span>
              </div>
              <span className="text-xs text-amber-800">
                Returned by <strong>{b.returnedBy}</strong>
              </span>
            </div>

            <div className="p-5 space-y-4">
              {/* Mandatory HQ Correction Note */}
              <div className="bg-amber-50/40 border-l-4 border-amber-500 p-3 rounded-r-lg text-xs text-slate-700">
                <strong className="text-amber-900 block mb-1">HQ Correction Note:</strong>
                {b.correctionNote}
              </div>

              {/* Granular Review Comments Attached to Items/Docs */}
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                  <span>Itemized HQ Review Comments ({b.comments.length})</span>
                </h4>
                <div className="space-y-2">
                  {b.comments.map((c) => (
                    <div
                      key={c.id}
                      className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs flex items-start justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono">
                            {c.targetType}
                          </span>
                          <span className="font-semibold text-slate-800">{c.targetLabel}</span>
                        </div>
                        <p className="text-slate-600">{c.comment}</p>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">{c.author}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button: Clone to Rev N+1 */}
              <div className="pt-2 flex items-center justify-end">
                <Button
                  variant="primary"
                  onClick={() => onStartRevision(b)}
                  className="flex items-center space-x-1.5 text-xs bg-amber-600 hover:bg-amber-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Clone into Revision {b.revisionNumber + 1} & Edit</span>
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
