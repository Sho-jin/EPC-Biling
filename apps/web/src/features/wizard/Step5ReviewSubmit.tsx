import React, { useState } from 'react';
import { WizardDraft, deleteDraftFromIDB } from '../../lib/idb';
import { api, ApiClient, isUuid } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
import { DEMO_PROJECTS, DEMO_CONTRACTS, getDemoBills, upsertDemoBill } from '../../lib/demo-data';
import { MANDATORY_CHECKLIST } from './Step4DocumentsEvidence';
import { AlertTriangle, Send, FileCheck, CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui/button';

interface Step5Props {
  draft: WizardDraft;
  onSubmitSuccess: (billResult: any) => void;
}

export const Step5ReviewSubmit: React.FC<Step5Props> = ({ draft, onSubmitSuccess }) => {
  const { user, isAuthenticated } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [declared, setDeclared] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  let totalWorkValuePreGst = 0;
  const itemizedRows = draft.selectedItems.map((item) => {
    const currentQty = item.measurements.reduce((sum, m) => sum + m.calculatedQty, 0);
    const certifiedRate = item.contractRate * (item.partRatePct / 100);
    const amount = currentQty * certifiedRate;
    totalWorkValuePreGst += amount;
    return { ...item, currentQty, certifiedRate, amount };
  });

  const gstPct = 12.0;
  const outputGst = totalWorkValuePreGst * (gstPct / 100);
  const grossBillAmount = totalWorkValuePreGst + outputGst;

  // Stage 6 Deductions (Pre-GST base)
  const itTds = totalWorkValuePreGst * 0.02;
  const gstTds = totalWorkValuePreGst * 0.02;
  const labourCess = totalWorkValuePreGst * 0.01;
  const totalStage6 = itTds + gstTds + labourCess;

  // Stage 7 Deductions
  const retention = totalWorkValuePreGst * 0.05;
  const totalStage7 = retention;

  const totalDeductions = totalStage6 + totalStage7;
  const netPayable = grossBillAmount - totalDeductions;

  const hasItems = itemizedRows.length > 0;
  const hasMeasurements = itemizedRows.some((i) => i.currentQty !== 0);
  const missingMandatoryDocs = MANDATORY_CHECKLIST.filter(
    (item) => item.required && !draft.documents.some((d) => d.documentType === item.type)
  );
  const canSubmit = hasItems && hasMeasurements && declared && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    const idempotencyKey = `bill-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    try {
      if (isAuthenticated && ApiClient.getToken() && isUuid(draft.projectId) && isUuid(draft.contractId)) {
        let targetBillId = draft.serverBillId;
        if (!targetBillId || !isUuid(targetBillId)) {
          const created = await api.createDraftBill({
            projectId: draft.projectId,
            contractId: draft.contractId,
            billType: draft.billType,
            billingPeriodStart: draft.billingPeriodStart,
            billingPeriodEnd: draft.billingPeriodEnd,
            billDate: draft.billDate,
          });
          targetBillId = created?.bill?.id;
        }
        if (targetBillId) {
          const payload = {
            projectId: draft.projectId,
            contractId: draft.contractId,
            billType: draft.billType,
            billingPeriodStart: draft.billingPeriodStart,
            billingPeriodEnd: draft.billingPeriodEnd,
            billDate: draft.billDate,
            items: draft.selectedItems,
            documents: draft.documents,
          };
          const res = await api.submitBill(targetBillId, payload, idempotencyKey);
          await deleteDraftFromIDB(draft.id);
          onSubmitSuccess(res);
          return;
        }
      }

      // Offline Demo submission — persist to Demo Queue & clear local draft
      const existingBills = getDemoBills();
      const seqNum = String(existingBills.length + 1).padStart(3, '0');
      const billNumber = draft.billNumber || `${draft.billType}/${seqNum}`;
      const projectObj = DEMO_PROJECTS.find((p) => p.id === draft.projectId);
      const contractObj = (DEMO_CONTRACTS[draft.projectId] || []).find(
        (c) => c.id === draft.contractId
      );
      const demoId = draft.serverBillId || `bill-demo-${Date.now()}`;

      upsertDemoBill({
        billId: demoId,
        currentRevisionId: `rev-${demoId}-${draft.revisionNumber ?? 0}`,
        billNumber,
        billType: draft.billType,
        status: 'SUBMITTED',
        projectId: draft.projectId,
        projectName: projectObj?.name || 'EPC Project',
        projectCode: projectObj?.projectCode || 'EPC-01',
        contractId: draft.contractId,
        contractNo: contractObj?.contractNo || contractObj?.name || 'CONTRACT-01',
        createdByName: user?.fullName || 'Rajesh Sharma (Site Engineer)',
        creatorId: user?.id || '11111111-1111-1111-1111-111111111111',
        revisionNumber: draft.revisionNumber ?? 0,
        submittedAt: new Date().toISOString(),
        billingPeriodStart: draft.billingPeriodStart,
        billingPeriodEnd: draft.billingPeriodEnd,
        billDate: draft.billDate,
        workValuePreGst: totalWorkValuePreGst,
        outputGstAmount: outputGst,
        grossBillAmount,
        totalDeductions,
        netPayableAmount: netPayable,
        paidAmount: 0,
        ageingDays: 0,
        items: itemizedRows.map((r) => ({
          boqItemId: r.boqItemId,
          itemNo: r.itemNo,
          description: r.description,
          unit: r.unit,
          contractRate: r.contractRate,
          partRatePct: r.partRatePct,
          previousCumulativeQty: r.previousCumulativeQty,
          currentQty: r.currentQty,
          amount: r.amount,
          measurements: r.measurements,
        })),
        documents: draft.documents.map((d) => ({
          id: d.id,
          documentType: d.documentType,
          fileName: d.fileName,
          fileSize: d.fileSize,
          verificationStatus: 'PENDING',
          meta: `Size: ${(d.fileSize / 1024).toFixed(1)} KB • Uploaded via Wizard`,
        })),
        comments: [],
        payments: [],
      });

      await deleteDraftFromIDB(draft.id);
      onSubmitSuccess({
        bill: { id: demoId, billNumber, status: 'SUBMITTED' },
        calculationSnapshot: { netPayableAmount: netPayable.toFixed(2) },
      });
    } catch (err: any) {
      setSubmitError(err?.message ?? 'Bill submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start space-x-3">
        <FileCheck className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-blue-900">Step 5: Review &amp; Submit Bill to HQ Queue</h4>
          <p className="text-xs text-blue-700 mt-0.5">
            Inspect itemized work values and server-calculated statutory deductions. Submitting freezes an immutable calculation snapshot.
          </p>
        </div>
      </div>

      {submitError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-lg text-xs flex items-center space-x-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Pre-Submission Readiness Checklist */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5">
        <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-1">
          Submission Readiness Checklist
        </div>
        <div className="flex items-center space-x-2">
          {hasItems ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
          )}
          <span className={hasItems ? 'text-slate-700' : 'text-rose-700 font-medium'}>
            {hasItems
              ? `${itemizedRows.length} BOQ item(s) selected`
              : 'No BOQ items selected — return to Step 2'}
          </span>
        </div>
        <div className="flex items-center space-x-2">
          {hasMeasurements ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
          )}
          <span className={hasMeasurements ? 'text-slate-700' : 'text-rose-700 font-medium'}>
            {hasMeasurements
              ? 'Measurement book quantities recorded'
              : 'Zero certified quantity — add measurements in Step 3'}
          </span>
        </div>
        {missingMandatoryDocs.length > 0 && (
          <div className="flex items-center space-x-2 text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>
              Advisory: {missingMandatoryDocs.length} mandatory document checklist item(s) still unattached in Step 4.
            </span>
          </div>
        )}
      </div>

      {/* Itemized Work Certified Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-semibold text-xs text-slate-700">
          Certified BOQ Items ({itemizedRows.length} items)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="bg-slate-50/50 text-slate-500 font-semibold border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4">Item No &amp; Description</th>
                <th className="py-2.5 px-3 text-right">Contract Rate</th>
                <th className="py-2.5 px-3 text-center">Part-Rate</th>
                <th className="py-2.5 px-3 text-right">Current Qty</th>
                <th className="py-2.5 px-4 text-right">Current Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemizedRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No BOQ items selected yet.
                  </td>
                </tr>
              ) : (
                itemizedRows.map((item) => (
                  <tr key={item.boqItemId}>
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-bold text-slate-900 mr-2">{item.itemNo}</span>
                      <span className="text-slate-600">{item.description}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                      ₹{item.contractRate.toLocaleString('en-IN')}/{item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-700">{item.partRatePct}%</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {item.currentQty.toFixed(4)} {item.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                      ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 8-Stage Calculation Engine Financial Breakdown */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
          8-Stage Indian Government Financial Calculation Breakdown
        </h4>

        <div className="space-y-2 text-xs divide-y divide-slate-100">
          <div className="flex justify-between gap-2 py-1.5 text-slate-700">
            <span>Stage 3: Taxable Work Value Executed (W_curr)</span>
            <span className="font-mono font-bold text-slate-900 whitespace-nowrap">
              ₹{totalWorkValuePreGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex justify-between gap-2 py-1.5 text-slate-700">
            <span>Stage 4: Output Works Contract GST (12.00%)</span>
            <span className="font-mono font-bold text-emerald-700 whitespace-nowrap">
              +₹{outputGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex justify-between gap-2 py-2 text-slate-900 font-bold bg-slate-50 px-2 rounded">
            <span>Stage 5: Gross Bill Amount (G_post = W_curr + GST)</span>
            <span className="font-mono whitespace-nowrap">
              ₹{grossBillAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="pt-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
              Stage 6: Statutory Tax Deductions (Pre-GST Base)
            </span>
            <div className="space-y-1 pl-3">
              <div className="flex justify-between gap-2 text-slate-600">
                <span>• Income Tax TDS (Section 194C) @ 2.0%</span>
                <span className="font-mono text-rose-700 whitespace-nowrap">
                  -₹{itTds.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-slate-600">
                <span>• GST-TDS (Section 51) @ 2.0% (1% CGST + 1% SGST)</span>
                <span className="font-mono text-rose-700 whitespace-nowrap">
                  -₹{gstTds.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-slate-600">
                <span>• BOCW Labour Welfare Cess @ 1.0%</span>
                <span className="font-mono text-rose-700 whitespace-nowrap">
                  -₹{labourCess.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
              Stage 7: Contractual Retentions &amp; Recoveries
            </span>
            <div className="space-y-1 pl-3">
              <div className="flex justify-between gap-2 text-slate-600">
                <span>• Security Deposit / Retention Money @ 5.0%</span>
                <span className="font-mono text-rose-700 whitespace-nowrap">
                  -₹{retention.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t-2 border-slate-300 flex justify-between items-center gap-2 bg-blue-50/70 p-3 rounded-lg">
            <div>
              <span className="text-xs text-blue-900 font-bold block uppercase tracking-wide">
                Stage 8: Net Payable Amount
              </span>
              <span className="text-[10px] text-blue-700">
                G_post minus Total Statutory &amp; Contractual Deductions
              </span>
            </div>
            <span className="text-lg font-mono font-extrabold text-blue-700 whitespace-nowrap">
              ₹{netPayable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Statutory Field Declaration Checkbox */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start space-x-3">
        <input
          type="checkbox"
          id="certify-decl"
          checked={declared}
          onChange={(e) => setDeclared(e.target.checked)}
          className="mt-1 h-4 w-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
        />
        <label htmlFor="certify-decl" className="text-xs text-slate-700 cursor-pointer select-none leading-relaxed">
          <strong>Site Certification Declaration:</strong> I hereby certify that the measurements recorded in this Measurement Book have been personally taken by me at the construction site, verified against approved drawings, and conform strictly to departmental specifications.
        </label>
      </div>

      {/* Submit Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2">
        {!declared && hasItems && hasMeasurements && (
          <span className="text-xs text-amber-700 font-medium">
            Check the Site Certification Declaration above to enable submission.
          </span>
        )}
        <Button
          size="lg"
          variant="primary"
          disabled={!canSubmit}
          onClick={handleSubmit}
          className="w-full sm:w-auto flex items-center justify-center space-x-2 px-8"
        >
          {submitting ? (
            <span>Submitting Bill...</span>
          ) : (
            <>
              <Send className="h-4 w-4" />
              <span>Submit RA Bill to HQ</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
};
