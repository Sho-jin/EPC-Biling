import React, { useEffect, useState } from 'react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { CheckSquare, Eye, RefreshCw, ShieldAlert } from 'lucide-react';
import { SplitPaneReviewModal } from './SplitPaneReviewModal';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api-client';
import { getDemoBills, saveDemoBills, DemoBillRecord } from '../../lib/demo-data';
import { UserRole } from '@epc-billflow/shared';

export interface QueueItem {
  billId: string;
  currentRevisionId?: string;
  billNumber: string;
  billType?: string;
  projectName: string;
  projectCode: string;
  contractNo: string;
  createdByName: string;
  creatorId: string;
  revisionNumber: number;
  submittedAt: string;
  netPayableAmount: number;
  ageingDays: number;
  workValuePreGst?: number;
  outputGstAmount?: number;
  grossBillAmount?: number;
  totalDeductions?: number;
  documents?: DemoBillRecord['documents'];
  comments?: DemoBillRecord['comments'];
}

function mapDemoToQueueItem(b: DemoBillRecord): QueueItem {
  return {
    billId: b.billId,
    currentRevisionId: b.currentRevisionId,
    billNumber: b.billNumber,
    billType: b.billType,
    projectName: b.projectName,
    projectCode: b.projectCode,
    contractNo: b.contractNo,
    createdByName: b.createdByName,
    creatorId: b.creatorId,
    revisionNumber: b.revisionNumber,
    submittedAt: b.submittedAt,
    netPayableAmount: b.netPayableAmount,
    ageingDays: b.ageingDays,
    workValuePreGst: b.workValuePreGst,
    outputGstAmount: b.outputGstAmount,
    grossBillAmount: b.grossBillAmount,
    totalDeductions: b.totalDeductions,
    documents: b.documents,
    comments: b.comments,
  };
}

export const ApprovalQueueView: React.FC = () => {
  const { isAuthenticated, role } = useAuth();
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedBill, setSelectedBill] = useState<QueueItem | null>(null);
  const [ageingFilter, setAgeingFilter] = useState('ALL');
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    setNotice(null);
    if (isAuthenticated) {
      try {
        const rows = await api.getApprovalsQueue();
        const mapped: QueueItem[] = (rows || []).map((row: any) => {
          const submittedAt = row.submitted_at || row.created_at || new Date().toISOString();
          const ageingDays = Math.max(
            0,
            Math.floor((Date.now() - new Date(submittedAt).getTime()) / (1000 * 60 * 60 * 24))
          );
          return {
            billId: row.bill_id || row.id,
            currentRevisionId: row.current_revision_id,
            billNumber: row.bill_number || 'RA/001',
            billType: row.bill_type || 'RA',
            projectName: row.project_name || 'Project',
            projectCode: row.project_code || '',
            contractNo: row.contract_no || '',
            createdByName: row.created_by_name || 'Engineer',
            creatorId: row.creator_id || row.created_by || '',
            revisionNumber: row.revision_number ?? 0,
            submittedAt,
            netPayableAmount: Number(row.net_payable_amount || 0),
            ageingDays,
          };
        });
        setQueueItems(mapped);
        setLoading(false);
        return;
      } catch {
        setNotice('Unable to fetch live approval queue for this role — displaying demo queue.');
      }
    }

    const demoQueue = getDemoBills()
      .filter((b) => ['SUBMITTED', 'UNDER_REVIEW', 'RESUBMITTED'].includes(b.status))
      .map(mapDemoToQueueItem);
    setQueueItems(demoQueue);
    setLoading(false);
  };

  useEffect(() => {
    loadQueue();
  }, [isAuthenticated, role]);

  const handleBillActionComplete = (
    billId: string,
    action: 'APPROVED' | 'RETURNED' | 'REJECTED',
    note?: string
  ) => {
    setQueueItems((prev) => prev.filter((item) => item.billId !== billId));
    const demoBills = getDemoBills();
    const updated = demoBills.map((b) => {
      if (b.billId !== billId) return b;
      if (action === 'RETURNED') {
        return {
          ...b,
          status: 'RETURNED',
          correctionNote: note || b.correctionNote || 'Returned by HQ Reviewer',
        };
      }
      return { ...b, status: action };
    });
    saveDemoBills(updated);
  };

  const getAgeingBadge = (days: number) => {
    if (days <= 7) return <Badge variant="success">0–7 Days ({days}d)</Badge>;
    if (days <= 15) return <Badge variant="warning">8–15 Days ({days}d)</Badge>;
    if (days <= 30) return <Badge variant="danger">16–30 Days ({days}d)</Badge>;
    return <Badge variant="danger">30+ Days Critical ({days}d)</Badge>;
  };

  const filteredQueue = queueItems.filter((item) => {
    if (ageingFilter === '0-7') return item.ageingDays <= 7;
    if (ageingFilter === '8-15') return item.ageingDays > 7 && item.ageingDays <= 15;
    if (ageingFilter === '16-30') return item.ageingDays > 15 && item.ageingDays <= 30;
    return true;
  });

  const isSiteRole = role === UserRole.SITE_ENGINEER || role === UserRole.SITE_SUPERVISOR;

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
            <CheckSquare className="h-5 w-5 text-blue-600 shrink-0" />
            <span>HQ Verification &amp; Approval Queue</span>
          </h2>
          <p className="text-xs text-slate-500">
            Split-pane document review, item-level review comments, and formal approval authority.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Ageing Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-200/70 p-1 rounded-lg text-xs">
            {[
              { key: 'ALL', label: 'All Ageing', activeClass: 'bg-white text-slate-900 shadow-sm' },
              { key: '0-7', label: '0–7 Days', activeClass: 'bg-white text-emerald-800 shadow-sm' },
              { key: '8-15', label: '8–15 Days', activeClass: 'bg-white text-amber-800 shadow-sm' },
              { key: '16-30', label: '16–30 Days', activeClass: 'bg-white text-rose-800 shadow-sm' },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setAgeingFilter(tab.key)}
                className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                  ageingFilter === tab.key ? tab.activeClass : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={loadQueue} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {isSiteRole && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start space-x-2">
          <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>View-Only Site Engineer Session:</strong> Approval authority requires{' '}
            <span className="font-semibold">HQ Approver</span> or{' '}
            <span className="font-semibold">Management</span> role, and creators are always blocked from approving their own bills.
          </span>
        </div>
      )}

      {notice && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-xs text-blue-900">
          {notice}
        </div>
      )}

      {filteredQueue.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
          No bills waiting in this queue bucket.
        </div>
      ) : (
        <>
          {/* Mobile Card Layout (< md) — Prevents horizontal clipping on 390px viewports */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredQueue.map((item) => (
              <div
                key={item.billId}
                className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                      {item.billNumber}
                    </span>
                    <Badge variant="info">Rev {item.revisionNumber}</Badge>
                  </div>
                  {getAgeingBadge(item.ageingDays)}
                </div>

                <div>
                  <div className="text-sm font-semibold text-slate-900">{item.projectName}</div>
                  <div className="text-[11px] text-slate-500 font-mono">{item.contractNo}</div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-700 font-medium">{item.createdByName}</div>
                    <div className="font-mono font-bold text-slate-900 text-sm mt-0.5 whitespace-nowrap">
                      ₹{item.netPayableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedBill(item)}
                    className="text-xs flex items-center space-x-1 shrink-0"
                  >
                    <Eye className="h-3.5 w-3.5 text-blue-600" />
                    <span>Review Bill</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Bill Number</th>
                    <th className="py-3 px-3">Project &amp; Contract</th>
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
                          <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded whitespace-nowrap">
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
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 text-sm whitespace-nowrap">
                        ₹{item.netPayableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedBill(item)}
                          className="text-xs flex items-center space-x-1 mx-auto whitespace-nowrap"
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
          </div>
        </>
      )}

      {selectedBill && (
        <SplitPaneReviewModal
          bill={selectedBill}
          onClose={() => setSelectedBill(null)}
          onActionComplete={handleBillActionComplete}
        />
      )}
    </div>
  );
};
