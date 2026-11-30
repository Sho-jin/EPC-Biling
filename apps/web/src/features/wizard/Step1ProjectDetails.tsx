import React, { useEffect, useState } from 'react';
import { BillType } from '@epc-billflow/shared';
import { WizardDraft } from '../../lib/idb';
import { Building2, Calendar, Hash } from 'lucide-react';
import { api } from '../../lib/api-client';
import type { Project, Contract } from '../../lib/api-client';

interface Step1Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

export const Step1ProjectDetails: React.FC<Step1Props> = ({ draft, onChange }) => {
  // State for projects and contracts
  const [projects, setProjects] = useState<Project[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [errorProjects, setErrorProjects] = useState<string | null>(null);
  const [errorContracts, setErrorContracts] = useState<string | null>(null);

  // Load projects on mount
  useEffect(() => {
    setLoadingProjects(true);
    api
      .getProjects()
      .then((data) => {
        setProjects(data);
        setErrorProjects(null);
      })
      .catch(() => {
        setErrorProjects('Failed to load projects');
        setProjects([]);
      })
      .finally(() => setLoadingProjects(false));
  }, []);

  // Load contracts when a project is selected
  useEffect(() => {
    if (!draft.projectId) {
      setContracts([]);
      return;
    }
    setLoadingContracts(true);
    api
      .getContracts(draft.projectId)
      .then((data) => {
        setContracts(data);
        setErrorContracts(null);
      })
      .catch(() => {
        setErrorContracts('Failed to load contracts');
        setContracts([]);
      })
      .finally(() => setLoadingContracts(false));
  }, [draft.projectId]);

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start space-x-3">
        <Building2 className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-blue-900">Step 1: Project &amp; Bill Identification</h4>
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
            value={draft.projectId || ''}
            onChange={(e) => onChange({ projectId: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={loadingProjects}
          >
            <option value="">{loadingProjects ? 'Loading projects…' : 'Select a project'}</option>
            {errorProjects && <option value="">⚠ {errorProjects}</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Contract Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contract Agreement</label>
          <select
            value={draft.contractId || ''}
            onChange={(e) => onChange({ contractId: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={!draft.projectId || loadingContracts}
          >
            <option value="">{loadingContracts ? 'Loading contracts…' : 'Select a contract'}</option>
            {errorContracts && <option value="">⚠ {errorContracts}</option>}
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Bill Type */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bill Type</label>
          <select
            value={draft.billType}
            onChange={(e) => onChange({ billType: e.target.value as any })}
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
            <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-sans">FOR UPDATE Lock</span>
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
