import React, { useEffect, useState } from 'react';
import { RotateCcw, MessageSquare } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api-client';
import { getDemoBills } from '../../lib/demo-data';

interface ReturnedBillsProps {
  onStartRevision: (bill: any) => void;
}

export const ReturnedBillsView: React.FC<ReturnedBillsProps> = ({ onStartRevision }) => {
  const { isAuthenticated } = useAuth();
  const [returnedBills, setReturnedBills] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      if (isAuthenticated) {
        try {
          const rows = await api.getBills('RETURNED');
          if (active && Array.isArray(rows) && rows.length > 0) {
            setReturnedBills(
              rows.map((r: any) => ({
                billId: r.id,
                billNumber: r.bill_number,
                billType: r.bill_type,
                projectId: r.project_id,
                contractId: r.contract_id,
                projectName: r.project_name || 'Project',
                contractNo: r.contract_no || '',
                revisionNumber: r.revision_number ?? 0,
                returnedBy: 'HQ Reviewer',
                correctionNote: r.correction_note || 'Corrections requested by HQ.',
                billingPeriodStart: r.billing_period_start,
                billingPeriodEnd: r.billing_period_end,
                comments: [],
                items: [],
              }))
            );
            setLoading(false);
            return;
          }
        } catch {
          // fall back to demo store
        }
      }
      if (active) {
        const demoReturned = getDemoBills().filter((b) => b.status === 'RETURNED');
        setReturnedBills(demoReturned);
        setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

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

      {loading ? (
        <div className="text-xs text-slate-500 py-8 text-center">Loading returned revisions…</div>
      ) : returnedBills.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
          No bills currently returned for correction.
        </div>
      ) : (
        <div className="space-y-4">
          {returnedBills.map((b) => (
            <div key={b.billId} className="bg-white rounded-xl border border-amber-200 shadow-sm overflow-hidden">
              <div className="bg-amber-50/70 px-5 py-3 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-sm bg-white border border-amber-300 text-amber-900 px-2.5 py-0.5 rounded shadow-sm">
                    {b.billNumber}
                  </span>
                  <Badge variant="warning">Revision {b.revisionNumber} Returned</Badge>
                  <span className="text-xs text-slate-600 font-medium">{b.projectName}</span>
                </div>
                <span className="text-xs text-amber-800">
                  Returned by <strong>{b.returnedBy || 'HQ Approver'}</strong>
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div className="bg-amber-50/40 border-l-4 border-amber-500 p-3 rounded-r-lg text-xs text-slate-700">
                  <strong className="text-amber-900 block mb-1">HQ Correction Note:</strong>
                  {b.correctionNote || 'Please inspect review comments and resubmit.'}
                </div>

                {b.comments && b.comments.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                      <span>Itemized HQ Review Comments ({b.comments.length})</span>
                    </h4>
                    <div className="space-y-2">
                      {b.comments.map((c: any) => (
                        <div
                          key={c.id}
                          className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center space-x-2">
                              <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono">
                                {c.targetType}
                              </span>
                              <span className="font-semibold text-slate-800">{c.targetLabel || c.targetType}</span>
                            </div>
                            <p className="text-slate-600">{c.comment}</p>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">{c.author}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end">
                  <Button
                    variant="primary"
                    onClick={() => onStartRevision(b)}
                    className="flex items-center space-x-1.5 text-xs bg-amber-600 hover:bg-amber-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Clone into Revision {b.revisionNumber + 1} &amp; Edit</span>
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
