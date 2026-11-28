import React from 'react';
import { BillType } from '@epc-billflow/shared';
import { WizardDraft } from '../../lib/idb';
import { Building2, Calendar, Hash } from 'lucide-react';

interface Step1Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

export const Step1ProjectDetails: React.FC<Step1Props> = ({ draft, onChange }) => {
  return (
    <div className="space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start space-x-3">
        <Building2 className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-blue-900">Step 1: Project & Bill Identification</h4>
          <p className="text-xs text-blue-700 mt-0.5">
            Select contract scope and billing period. The backend assigns a concurrency-safe sequential bill number upon creation.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Project Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Project Scope</label>
          <select
            value={draft.projectId}
            onChange={(e) => onChange({ projectId: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="proj-mumbai-metro">Mumbai Metro Line 4 — Package C02 (MMRDA)</option>
            <option value="proj-delhi-pwd">Delhi PWD — Elevated Flyover Corridor</option>
            <option value="proj-nhai-highway">NHAI — 4-Lane Highway Expansion (NH-48)</option>
          </select>
        </div>

        {/* Contract Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contract Agreement</label>
          <select
            value={draft.contractId}
            onChange={(e) => onChange({ contractId: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="cont-mmrda-2024-01">AGR-2024/MMRDA/CIVIL-04 (Value: ₹125.00 Cr)</option>
            <option value="cont-pwd-2024-02">AGR-2024/PWD/FLY-09 (Value: ₹48.50 Cr)</option>
          </select>
        </div>

        {/* Bill Type */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bill Type</label>
          <select
            value={draft.billType}
            onChange={(e) => onChange({ billType: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value={BillType.RA}>Running Account (RA Bill)</option>
            <option value={BillType.FINAL}>Final Bill</option>
            <option value={BillType.ADVANCE}>Mobilization / Secured Advance</option>
            <option value={BillType.SUPPLEMENTARY}>Supplementary Bill</option>
            <option value={BillType.EXTRA_ITEM}>Extra Item Bill</option>
          </select>
        </div>

        {/* Bill Number Preview */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center space-x-1">
            <Hash className="h-3.5 w-3.5 text-slate-400" />
            <span>Assigned Sequential Bill Number</span>
          </label>
          <div className="bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-sm font-mono font-semibold text-slate-800 flex items-center justify-between">
            <span>{draft.billType}/001 (Auto-Locked)</span>
            <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-sans">
              FOR UPDATE Lock
            </span>
          </div>
        </div>

        {/* Billing Period Start */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center space-x-1">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <span>Period From</span>
          </label>
          <input
            type="date"
            value={draft.billingPeriodStart}
            onChange={(e) => onChange({ billingPeriodStart: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Billing Period End */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center space-x-1">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <span>Period To</span>
          </label>
          <input
            type="date"
            value={draft.billingPeriodEnd}
            onChange={(e) => onChange({ billingPeriodEnd: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Bill Date */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bill Certification Date</label>
          <input
            type="date"
            value={draft.billDate}
            onChange={(e) => onChange({ billDate: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
    </div>
  );
};
