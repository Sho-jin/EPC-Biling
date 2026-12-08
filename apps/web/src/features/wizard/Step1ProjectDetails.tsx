import React, { useEffect, useState } from 'react';
import { BillType } from '@epc-billflow/shared';
import { WizardDraft } from '../../lib/idb';
import { Building2, Calendar, Hash } from 'lucide-react';
import { api, isUuid } from '../../lib/api-client';
import type { Project, Contract } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
import { DEMO_PROJECTS, DEMO_CONTRACTS } from '../../lib/demo-data';

interface Step1Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

export const Step1ProjectDetails: React.FC<Step1Props> = ({ draft, onChange }) => {
  const { isAuthenticated } = useAuth();
  const [projects, setProjects] = useState<Project[]>(DEMO_PROJECTS);
  const [contracts, setContracts] = useState<Contract[]>(
    DEMO_CONTRACTS[draft.projectId] || DEMO_CONTRACTS[DEMO_PROJECTS[0].id] || []
  );
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingContracts, setLoadingContracts] = useState(false);

  // Load projects on mount (only hit live API when authenticated; otherwise use demo catalog)
  useEffect(() => {
    if (!isAuthenticated) {
      setProjects(DEMO_PROJECTS);
      if (!draft.projectId && DEMO_PROJECTS.length > 0) {
        const firstProj = DEMO_PROJECTS[0];
        const firstCont = (DEMO_CONTRACTS[firstProj.id] || [])[0];
        onChange({
          projectId: firstProj.id,
          contractId: firstCont?.id || '',
        });
      }
      return;
    }

    let active = true;
    setLoadingProjects(true);
    api
      .getProjects()
      .then((data) => {
        if (!active) return;
        const list = data && data.length > 0 ? data : DEMO_PROJECTS;
        setProjects(list);
        if (!draft.projectId && list.length > 0) {
          onChange({ projectId: list[0].id });
        }
      })
      .catch(() => {
        if (!active) return;
        setProjects(DEMO_PROJECTS);
      })
      .finally(() => {
        if (active) setLoadingProjects(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Load contracts when a project is selected
  useEffect(() => {
    if (!draft.projectId) {
      setContracts([]);
      return;
    }

    const demoFallback = DEMO_CONTRACTS[draft.projectId] || [];
    if (!isAuthenticated || !isUuid(draft.projectId)) {
      setContracts(demoFallback);
      if (demoFallback.length > 0 && !demoFallback.some((c) => c.id === draft.contractId)) {
        onChange({ contractId: demoFallback[0].id });
      }
      return;
    }

    let active = true;
    setLoadingContracts(true);
    api
      .getContracts(draft.projectId)
      .then((data) => {
        if (!active) return;
        const list = data && data.length > 0 ? data : demoFallback;
        setContracts(list);
        if (list.length > 0 && !list.some((c) => c.id === draft.contractId)) {
          onChange({ contractId: list[0].id });
        }
      })
      .catch(() => {
        if (!active) return;
        setContracts(demoFallback);
      })
      .finally(() => {
        if (active) setLoadingContracts(false);
      });

    return () => {
      active = false;
    };
  }, [draft.projectId, isAuthenticated]);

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
            onChange={(e) => onChange({ projectId: e.target.value, contractId: '' })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={loadingProjects}
          >
            <option value="">{loadingProjects ? 'Loading projects…' : 'Select a project'}</option>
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
          <div className="bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-sm font-mono font-semibold text-slate-800 flex items-center justify-between gap-2">
            <span className="truncate">{draft.billNumber || `${draft.billType}/001 (Auto-Locked)`}</span>
            <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-sans whitespace-nowrap shrink-0">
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
