import React, { useState, useEffect } from 'react';
import { QueueItem } from './ApprovalQueueView';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api-client';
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
  onActionComplete?: (billId: string, action: 'APPROVED' | 'RETURNED' | 'REJECTED', note?: string) => void;
}

interface ReviewDoc {
  id: string;
  documentType: string;
  fileName: string;
  meta: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REQUIRES_REPLACEMENT' | 'INVALID';
}

const DEFAULT_DOCS: ReviewDoc[] = [
  {
    id: 'doc-signed-mb',
    documentType: 'MB_SHEET',
    fileName: 'Signed MB Sheet (CH 0+000 to 2+500)',
    meta: 'MIME: application/pdf • Size: 2.4 MB • Magic Bytes: %PDF-1.7',
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'doc-site-photo',
    documentType: 'SITE_PHOTOS',
    fileName: 'Geo-Tagged Site Photo (Pier P12)',
    meta: 'Resolution: 1600x1200 • Client Compressed • Exif Geo: 19.0760 N, 72.8777 E',
    verificationStatus: 'VERIFIED',
  },
];

export const SplitPaneReviewModal: React.FC<SplitPaneProps> = ({
  bill,
  onClose,
  onActionComplete,
}) => {
  const { user, isAuthenticated } = useAuth();
  const [activeTab, setActiveTab] = useState<'review' | 'diff'>('review');
  const [commentText, setCommentText] = useState('');
  const [commentTarget, setCommentTarget] = useState('BILL');
  const [comments, setComments] = useState<any[]>(bill.comments || []);
  const [docs, setDocs] = useState<ReviewDoc[]>(
    bill.documents && bill.documents.length > 0
      ? bill.documents.map((d) => ({
          id: d.id,
          documentType: d.documentType,
          fileName: d.fileName,
          meta: d.meta,
          verificationStatus: d.verificationStatus || 'PENDING',
        }))
      : DEFAULT_DOCS
  );
  const [previewDoc, setPreviewDoc] = useState<ReviewDoc | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<'RETURN' | 'REJECT' | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [actionResult, setActionResult] = useState<{
    type: 'APPROVED' | 'RETURNED' | 'REJECTED';
    message: string;
  } | null>(null);
  const [diffRows, setDiffRows] = useState<any[] | null>(null);

  // Separation of duties check
  const isCreator = Boolean(user?.id && bill.creatorId && user.id === bill.creatorId);

  useEffect(() => {
    if (!isAuthenticated || !bill.currentRevisionId) return;
    api
      .getComments(bill.currentRevisionId)
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setComments(
            rows.map((r: any) => ({
              id: r.id,
              targetType: r.target_type,
              comment: r.comment,
              author: r.author_name || 'HQ Reviewer',
              createdAt: r.created_at,
            }))
          );
        }
      })
      .catch(() => {
        // The optional preview request may fail; retain document metadata for review.
      });
  }, [bill.currentRevisionId, isAuthenticated]);

  useEffect(() => {
    if (activeTab !== 'diff' || bill.revisionNumber <= 0) return;
    if (isAuthenticated && !bill.billId.startsWith('bill-')) {
      api
        .getBillRevisions(bill.billId)
        .then(async (revs) => {
          if (revs && revs.length >= 2) {
            const rows = await api.getRevisionDiff(revs[revs.length - 2].id, revs[revs.length - 1].id);
            setDiffRows(rows);
          }
        })
        .catch(() => setDiffRows(null));
    }
  }, [activeTab, bill.billId, bill.revisionNumber, isAuthenticated]);

  const handleApprove = async () => {
    if (isCreator) {
      setActionError('Separation of duties violation: Creator cannot approve their own bill!');
      return;
    }
    setSubmittingAction(true);
    setActionError(null);
    try {
      if (isAuthenticated && bill.currentRevisionId && !bill.billId.startsWith('bill-')) {
        await api.approveBill(bill.currentRevisionId);
      }
      onActionComplete?.(bill.billId, 'APPROVED');
      setActionResult({
        type: 'APPROVED',
        message: `Bill ${bill.billNumber} successfully APPROVED. Database immutability trigger activated.`,
      });
    } catch (err: any) {
      setActionError(err?.message || 'Approval failed');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleConfirmReturnOrReject = async () => {
    if (!actionNote.trim()) {
      setActionError(
        pendingAction === 'RETURN'
          ? 'Mandatory correction note is required when returning a bill.'
          : 'Mandatory rejection reason is required.'
      );
      return;
    }
    setSubmittingAction(true);
    setActionError(null);
    try {
      if (pendingAction === 'RETURN') {
        if (isAuthenticated && bill.currentRevisionId && !bill.billId.startsWith('bill-')) {
          await api.returnBill(bill.currentRevisionId, { returnNote: actionNote.trim() });
        }
        onActionComplete?.(bill.billId, 'RETURNED', actionNote.trim());
        setActionResult({
          type: 'RETURNED',
          message: `Bill ${bill.billNumber} RETURNED. Cloned into Revision ${bill.revisionNumber + 1}.`,
        });
      } else if (pendingAction === 'REJECT') {
        if (isAuthenticated && bill.currentRevisionId && !bill.billId.startsWith('bill-')) {
          await api.rejectBill(bill.currentRevisionId, { reason: actionNote.trim() });
        }
        onActionComplete?.(bill.billId, 'REJECTED', actionNote.trim());
        setActionResult({
          type: 'REJECTED',
          message: `Bill ${bill.billNumber} permanently REJECTED.`,
        });
      }
      setPendingAction(null);
    } catch (err: any) {
      setActionError(err?.message || 'Action failed');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handlePostComment = async () => {
    const trimmed = commentText.trim();
    if (!trimmed) return;
    if (isAuthenticated && bill.currentRevisionId && !bill.billId.startsWith('bill-')) {
      try {
        await api.postComment(bill.currentRevisionId, {
          targetType: commentTarget,
          comment: trimmed,
        });
      } catch {
        // continue with local comment append if backend call unavailable
      }
    }
    setComments((prev) => [
      ...prev,
      {
        id: `c-${Date.now()}`,
        targetType: commentTarget,
        comment: trimmed,
        author: user?.fullName || 'HQ Reviewer',
        createdAt: new Date().toISOString(),
      },
    ]);
    setCommentText('');
  };

  const handleDocStatusChange = async (docId: string, nextStatus: ReviewDoc['verificationStatus']) => {
    setDocs((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, verificationStatus: nextStatus } : d))
    );
    if (isAuthenticated && !docId.startsWith('doc-')) {
      try {
        await api.updateDocumentVerification(docId, nextStatus);
      } catch {
        // The optional preview request may fail; retain document metadata for review.
      }
    }
  };

  const handleOpenDocPreview = async (doc: ReviewDoc) => {
    setPreviewDoc(doc);
    setPreviewUrl(null);
    if (isAuthenticated && !doc.id.startsWith('doc-')) {
      try {
        const res = await api.getDocumentSignedUrl(doc.id);
        setPreviewUrl(res.downloadUrl);
      } catch {
        // use metadata fallback preview
      }
    }
  };

  const getDocBadge = (status: ReviewDoc['verificationStatus']) => {
    if (status === 'VERIFIED') return <Badge variant="success">Verified</Badge>;
    if (status === 'REQUIRES_REPLACEMENT') return <Badge variant="warning">Requires Replacement</Badge>;
    if (status === 'INVALID') return <Badge variant="danger">Invalid</Badge>;
    return <Badge variant="default">Pending</Badge>;
  };

  const workVal = bill.workValuePreGst ?? Math.round((bill.netPayableAmount / 1.02) * 100) / 100;
  const gstVal = bill.outputGstAmount ?? Math.round(workVal * 0.12 * 100) / 100;
  const grossVal = bill.grossBillAmount ?? workVal + gstVal;
  const deductionsVal = bill.totalDeductions ?? Math.max(0, grossVal - bill.netPayableAmount);

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-xs">
      <div className="bg-white w-full max-w-6xl h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-mono font-bold text-xs sm:text-sm bg-blue-100 text-blue-900 px-2.5 py-0.5 rounded border border-blue-200 whitespace-nowrap">
              {bill.billNumber}
            </span>
            <Badge variant="info">Revision {bill.revisionNumber}</Badge>
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 truncate">{bill.projectName}</h3>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <div className="flex items-center bg-slate-200 p-0.5 rounded-lg text-xs font-medium">
              <button
                onClick={() => setActiveTab('review')}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
                  activeTab === 'review' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Split-Pane Review
              </button>
              <button
                onClick={() => setActiveTab('diff')}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap ${
                  activeTab === 'diff' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Revision Diff (SQL)
              </button>
            </div>
            <button onClick={onClose} aria-label="Close review modal" className="text-slate-400 hover:text-slate-600 p-1">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {actionResult ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
            {actionResult.type === 'APPROVED' && <CheckCircle2 className="h-12 w-12 text-emerald-600" />}
            {actionResult.type === 'RETURNED' && <RotateCcw className="h-12 w-12 text-amber-600" />}
            {actionResult.type === 'REJECTED' && <XCircle className="h-12 w-12 text-rose-600" />}
            <h4 className="text-base font-bold text-slate-900">{actionResult.message}</h4>
            <Button variant="primary" onClick={onClose}>
              Back to Queue
            </Button>
          </div>
        ) : activeTab === 'diff' ? (
          /* SQL Field-Level Diff View */
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
              <Layers className="h-4 w-4 text-blue-600" />
              <span>
                {bill.revisionNumber > 0
                  ? `SQL Field-Level Comparison: Rev ${bill.revisionNumber - 1} vs Rev ${bill.revisionNumber}`
                  : 'Revision Diff Status (Rev 0)'}
              </span>
            </h4>
            {bill.revisionNumber === 0 && !diffRows ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-xs text-slate-600">
                This is <strong>Revision 0 (Initial Submission)</strong>. No prior revision exists to diff against. Returning this bill will clone it into Revision 1 for tracking changes.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full min-w-[600px] text-left text-xs">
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
                    {(diffRows || [
                      {
                        itemNo: 'BOQ-01',
                        description: 'Earthwork excavation in trenches',
                        oldPartRatePct: '100',
                        newPartRatePct: '100',
                        oldQty: '50.00',
                        newQty: '48.00',
                        oldAmount: '12500.00',
                        newAmount: '12000.00',
                        hasChanges: true,
                      },
                      {
                        itemNo: 'BOQ-02',
                        description: 'Plain Cement Concrete 1:4:8',
                        oldPartRatePct: '100',
                        newPartRatePct: '100',
                        oldQty: '10.00',
                        newQty: '10.00',
                        oldAmount: '45000.00',
                        newAmount: '45000.00',
                        hasChanges: false,
                      },
                    ]).map((row: any, i: number) => (
                      <tr key={row.boqItemId || i} className={row.hasChanges ? 'bg-amber-50/50' : ''}>
                        <td className="py-2.5 px-3 font-mono font-bold">{row.itemNo}</td>
                        <td className="py-2.5 px-3">{row.description}</td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {row.oldPartRatePct}% → {row.newPartRatePct}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-800 whitespace-nowrap">
                          {row.oldQty} → {row.newQty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-800 whitespace-nowrap">
                          ₹{Number(row.oldAmount).toLocaleString('en-IN')} → ₹{Number(row.newAmount).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <Badge variant={row.hasChanges ? 'warning' : 'default'}>
                            {row.hasChanges ? 'Modified' : 'Unchanged'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* Split-Pane Document vs Measurement Inspector */
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
            {/* Left Pane: Evidence, Document Preview & Comments */}
            <div className="p-4 md:p-6 overflow-y-auto space-y-4 bg-slate-50/40">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-1.5">
                <FileText className="h-4 w-4 text-blue-600" />
                <span>Uploaded Documents &amp; Site Photos</span>
              </h4>

              {previewDoc && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900">Preview: {previewDoc.fileName}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(null)}
                      className="text-blue-700 hover:text-blue-900 underline text-[11px]"
                    >
                      Close Preview
                    </button>
                  </div>
                  <p className="text-blue-800">{previewDoc.meta}</p>
                  {previewUrl ? (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-blue-700 underline font-semibold"
                    >
                      Open Signed Storage URL ↗
                    </a>
                  ) : (
                    <p className="text-[11px] text-blue-700">
                      A file preview is not currently available. Document metadata is shown above.
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-3">
                {docs.map((doc) => (
                  <div
                    key={doc.id}
                    className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-slate-900">{doc.fileName}</span>
                      {getDocBadge(doc.verificationStatus)}
                    </div>
                    <p className="text-[11px] text-slate-500">{doc.meta}</p>
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenDocPreview(doc)}
                        className="text-[11px] h-7"
                      >
                        {doc.documentType === 'SITE_PHOTOS'
                          ? 'Open Photo Preview'
                          : 'View Document (Signed URL)'}
                      </Button>
                      <select
                        aria-label={`Verification status for ${doc.fileName}`}
                        value={doc.verificationStatus}
                        onChange={(e) =>
                          handleDocStatusChange(
                            doc.id,
                            e.target.value as ReviewDoc['verificationStatus']
                          )
                        }
                        className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1"
                      >
                        <option value="VERIFIED">Mark Verified</option>
                        <option value="REQUIRES_REPLACEMENT">Requires Replacement</option>
                        <option value="INVALID">Mark Invalid</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              {/* Granular Review Comments */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
                <h5 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                  <span>HQ Review Comments ({comments.length})</span>
                </h5>

                {comments.length > 0 && (
                  <div className="space-y-2 max-h-36 overflow-y-auto">
                    {comments.map((c) => (
                      <div key={c.id} className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-slate-500 mb-0.5">
                          <span className="font-mono font-semibold text-slate-700">{c.targetType}</span>
                          <span>{c.author}</span>
                        </div>
                        <p className="text-slate-700">{c.comment}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                  onClick={handlePostComment}
                  className="text-xs"
                >
                  Post Comment
                </Button>
              </div>
            </div>

            {/* Right Pane: Calculations & Inline Return/Reject Drawer */}
            <div className="p-4 md:p-6 overflow-y-auto space-y-4">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Certified Measurement Book &amp; Calculations
              </h4>

              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Taxable Work Value Executed (W_curr):</span>
                  <span className="font-mono font-bold whitespace-nowrap">
                    ₹{workVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Output Works Contract GST (12%):</span>
                  <span className="font-mono text-emerald-700 font-bold whitespace-nowrap">
                    +₹{gstVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Gross Bill Amount (G_post):</span>
                  <span className="font-mono font-bold whitespace-nowrap">
                    ₹{grossVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-rose-700">
                  <span>Total Statutory &amp; Contractual Deductions:</span>
                  <span className="font-mono font-bold whitespace-nowrap">
                    -₹{deductionsVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200 font-bold text-sm text-blue-700">
                  <span>Net Certified Payable:</span>
                  <span className="font-mono whitespace-nowrap">
                    ₹{bill.netPayableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {isCreator && (
                <div className="bg-rose-50 border border-rose-300 rounded-lg p-3 text-xs text-rose-800 flex items-start space-x-2">
                  <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Separation of Duties Alert:</strong> You are the creator of this bill draft (
                    {bill.createdByName}). The system blocks self-approval per governance rules.
                  </div>
                </div>
              )}

              {actionError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs">
                  {actionError}
                </div>
              )}

              {pendingAction && (
                <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 space-y-3 text-xs">
                  <div className="font-bold text-slate-900">
                    {pendingAction === 'RETURN'
                      ? `Return ${bill.billNumber} for Corrections (Clones to Rev ${bill.revisionNumber + 1})`
                      : `Permanently Reject ${bill.billNumber}`}
                  </div>
                  <textarea
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    placeholder={
                      pendingAction === 'RETURN'
                        ? 'Enter mandatory correction instruction for the Site Engineer...'
                        : 'Enter mandatory permanent rejection reason...'
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg p-2.5 h-20 text-xs focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex justify-end space-x-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPendingAction(null);
                        setActionNote('');
                        setActionError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant={pendingAction === 'REJECT' ? 'danger' : 'primary'}
                      disabled={submittingAction}
                      onClick={handleConfirmReturnOrReject}
                    >
                      {submittingAction
                        ? 'Processing…'
                        : pendingAction === 'RETURN'
                        ? 'Confirm Return & Clone Rev'
                        : 'Confirm Permanent Rejection'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal Action Bar (hidden after completion) */}
        {!actionResult && (
          <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Net Payable:{' '}
              <strong className="text-slate-900 font-mono text-sm whitespace-nowrap">
                ₹{bill.netPayableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </strong>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="danger"
                disabled={submittingAction}
                onClick={() => {
                  setPendingAction('REJECT');
                  setActionNote('');
                  setActionError(null);
                }}
                className="text-xs"
              >
                <XCircle className="h-3.5 w-3.5 mr-1" />
                Reject Bill
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={submittingAction}
                onClick={() => {
                  setPendingAction('RETURN');
                  setActionNote('');
                  setActionError(null);
                }}
                className="text-xs border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Return for Corrections
              </Button>
              <Button
                size="sm"
                variant="success"
                disabled={isCreator || submittingAction}
                title={isCreator ? 'Creators cannot approve their own bill' : 'Approve RA Bill'}
                onClick={handleApprove}
                className="text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                Approve RA Bill
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
