import React, { useState } from 'react';
import { QueueItem } from './ApprovalQueueView';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import {
  X,
  CheckCircle2,
  RotateCcw,
  XCircle,
  FileText,
  MessageSquare,
  ShieldAlert,
  Layers,
} from 'lucide-react';

interface SplitPaneProps {
  bill: QueueItem;
  onClose: () => void;
}

export const SplitPaneReviewModal: React.FC<SplitPaneProps> = ({ bill, onClose }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'review' | 'diff'>('review');
  const [actionNote, setActionNote] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentTarget, setCommentTarget] = useState('BILL');
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Separation of duties check
  const isCreator = user?.id === bill.creatorId;

  const handleApprove = () => {
    if (isCreator) {
      alert('Separation of duties violation: Creator cannot approve their own bill!');
      return;
    }
    setActionSuccess(`Bill ${bill.billNumber} successfully APPROVED. Database immutability trigger activated.`);
  };

  const handleReturn = () => {
    if (!actionNote.trim()) {
      alert('Mandatory correction note is required!');
      return;
    }
    setActionSuccess(`Bill ${bill.billNumber} RETURNED. Cloned into Revision ${bill.revisionNumber + 1}.`);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-xs">
      <div className="bg-white w-full max-w-6xl h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <span className="font-mono font-bold text-sm bg-blue-100 text-blue-900 px-2.5 py-0.5 rounded border border-blue-200">
              {bill.billNumber}
            </span>
            <Badge variant="info">Revision {bill.revisionNumber}</Badge>
            <h3 className="text-sm font-bold text-slate-800">{bill.projectName}</h3>
          </div>

          <div className="flex items-center space-x-2">
            <div className="flex items-center bg-slate-200 p-0.5 rounded-lg text-xs font-medium mr-2">
              <button
                onClick={() => setActiveTab('review')}
                className={`px-3 py-1 rounded-md ${
                  activeTab === 'review' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Split-Pane Review
              </button>
              <button
                onClick={() => setActiveTab('diff')}
                className={`px-3 py-1 rounded-md ${
                  activeTab === 'diff' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Revision Diff (SQL)
              </button>
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {actionSuccess ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <CheckCircle2 className="h-12 w-12 text-emerald-600" />
            <h4 className="text-base font-bold text-slate-900">{actionSuccess}</h4>
            <Button variant="primary" onClick={onClose}>
              Back to Queue
            </Button>
          </div>
        ) : activeTab === 'diff' ? (
          /* SQL Field-Level Diff View */
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
              <Layers className="h-4 w-4 text-blue-600" />
              <span>SQL Field-Level Comparison: Rev 0 vs Rev 1</span>
            </h4>
            <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50 text-slate-700 font-semibold border-b">
                <tr>
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3 text-center">Part-Rate % (Old → New)</th>
                  <th className="py-2.5 px-3 text-right">Quantity (Old → New)</th>
                  <th className="py-2.5 px-3 text-right">Amount (Old → New)</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-amber-50/50">
                  <td className="py-2.5 px-3 font-mono font-bold">BOQ-01</td>
                  <td className="py-2.5 px-3">Earthwork excavation in trenches</td>
                  <td className="py-2.5 px-3 text-center font-mono">100% → 100%</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-800">
                    50.00 → 48.00 cum
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-800">
                    ₹12,500 → ₹12,000
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <Badge variant="warning">Modified</Badge>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-mono font-bold">BOQ-02</td>
                  <td className="py-2.5 px-3">Plain Cement Concrete 1:4:8</td>
                  <td className="py-2.5 px-3 text-center font-mono">100% → 100%</td>
                  <td className="py-2.5 px-3 text-right font-mono">10.00 → 10.00 cum</td>
                  <td className="py-2.5 px-3 text-right font-mono">₹45,000 → ₹45,000</td>
                  <td className="py-2.5 px-3 text-center">
                    <Badge variant="default">Unchanged</Badge>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          /* Split-Pane Document vs Measurement Inspector */
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
            {/* Left Pane: Evidence & Document Checklist */}
            <div className="p-4 md:p-6 overflow-y-auto space-y-4 bg-slate-50/40">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-1.5">
                <FileText className="h-4 w-4 text-blue-600" />
                <span>Uploaded Documents & Site Photos</span>
              </h4>

              <div className="space-y-3">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-900">Signed MB Sheet (CH 0+000 to 2+500)</span>
                    <Badge variant="success">Verified</Badge>
                  </div>
                  <p className="text-[11px] text-slate-500">MIME: application/pdf • Size: 2.4 MB • Magic Bytes: %PDF-1.7</p>
                  <div className="pt-2 flex items-center space-x-2">
                    <Button size="sm" variant="outline" className="text-[11px] h-7">
                      View Document (Signed URL)
                    </Button>
                    <select className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1">
                      <option>Mark Verified</option>
                      <option>Requires Replacement</option>
                      <option>Mark Invalid</option>
                    </select>
                  </div>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-900">Geo-Tagged Site Photo (Pier P12)</span>
                    <Badge variant="success">Compressed 342 KB</Badge>
                  </div>
                  <p className="text-[11px] text-slate-500">Resolution: 1600x1200 • Client Compressed • Exif Geo: 19.0760 N, 72.8777 E</p>
                  <Button size="sm" variant="outline" className="text-[11px] h-7">
                    Open Photo Preview
                  </Button>
                </div>
              </div>

              {/* Add Granular Review Comment Form */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
                <h5 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                  <span>Attach Granular HQ Comment</span>
                </h5>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={commentTarget}
                    onChange={(e) => setCommentTarget(e.target.value)}
                    className="text-xs bg-slate-50 border border-slate-300 rounded-lg p-2"
                  >
                    <option value="BILL">Attach to Entire Bill</option>
                    <option value="BOQ_ITEM">Attach to BOQ Item</option>
                    <option value="MEASUREMENT">Attach to Measurement Row</option>
                    <option value="DOCUMENT">Attach to Document</option>
                  </select>
                </div>
                <textarea
                  placeholder="Enter specific correction instruction..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-2.5 h-16 focus:ring-2 focus:ring-blue-500"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!commentText.trim()}
                  onClick={() => {
                    alert('Comment recorded successfully');
                    setCommentText('');
                  }}
                  className="text-xs"
                >
                  Post Comment
                </Button>
              </div>
            </div>

            {/* Right Pane: Measurement Book Entries & Calculations */}
            <div className="p-4 md:p-6 overflow-y-auto space-y-4">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Certified Measurement Book & Calculations
              </h4>

              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">Taxable Work Value Executed (W_curr):</span>
                  <span className="font-mono font-bold">₹10,00,000.00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Output Works Contract GST (12%):</span>
                  <span className="font-mono text-emerald-700 font-bold">+₹1,20,000.00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Gross Bill Amount (G_post):</span>
                  <span className="font-mono font-bold">₹11,20,000.00</span>
                </div>
                <div className="flex justify-between text-rose-700">
                  <span>Total Statutory & Contractual Deductions:</span>
                  <span className="font-mono font-bold">-₹1,00,000.00</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200 font-bold text-sm text-blue-700">
                  <span>Net Certified Payable:</span>
                  <span className="font-mono">₹10,20,000.00</span>
                </div>
              </div>

              {/* Creator separation warning if applicable */}
              {isCreator && (
                <div className="bg-rose-50 border border-rose-300 rounded-lg p-3 text-xs text-rose-800 flex items-start space-x-2">
                  <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Separation of Duties Alert:</strong> You are the creator of this bill draft ({bill.createdByName}). The system will block self-approval per company governance rules.
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal Action Bar */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Net Payable: <strong className="text-slate-900 font-mono text-sm">₹{bill.netPayableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
          </div>

          <div className="flex items-center space-x-2">
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                const reason = prompt('Enter mandatory rejection reason:');
                if (reason) setActionSuccess(`Bill ${bill.billNumber} permanently REJECTED.`);
              }}
              className="text-xs"
            >
              <XCircle className="h-3.5 w-3.5 mr-1" />
              Reject Bill
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const note = prompt('Enter mandatory correction note for site return:');
                if (note) {
                  setActionNote(note);
                  handleReturn();
                }
              }}
              className="text-xs border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Return for Corrections
            </Button>
            <Button
              size="sm"
              variant="success"
              disabled={isCreator}
              onClick={handleApprove}
              className="text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
              Approve RA Bill
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
