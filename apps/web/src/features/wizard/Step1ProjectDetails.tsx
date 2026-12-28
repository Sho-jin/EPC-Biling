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
  const { isAuthenticated, isDemoMode } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [contractsError, setContractsError] = useState<string | null>(null);
  const [projectsAttempt, setProjectsAttempt] = useState(0);
  const [contractsAttempt, setContractsAttempt] = useState(0);

  // Load projects from the authenticated API. Demo records are used only in explicit demo mode.
  useEffect(() => {
    let active = true;

    if (isDemoMode && !isAuthenticated) {
      setProjects(DEMO_PROJECTS);
      setProjectsError(null);
      setLoadingProjects(false);
      return () => { active = false; };
    }

    if (!isAuthenticated) {
      setProjects([]);
      setProjectsError('Please sign in to load projects.');
      setLoadingProjects(false);
      return () => { active = false; };
    }

    setProjects([]);
    setProjectsError(null);
    setLoadingProjects(true);

    api.getProjects()
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setProjects(list);
        if (draft.projectId && !list.some((project) => project.id === draft.projectId)) {
          onChange({ projectId: '', contractId: '', selectedItems: [] });
        }
      })
      .catch((error: any) => {
        if (!active) return;
        setProjects([]);
        setProjectsError(error?.message || 'Unable to load projects. Please retry.');
      })
      .finally(() => {
        if (active) setLoadingProjects(false);
      });

    return () => { active = false; };
  }, [isAuthenticated, isDemoMode, projectsAttempt]);

  // Load contracts only for the currently selected project.
  useEffect(() => {
    let active = true;

    if (!draft.projectId) {
      setContracts([]);
      setContractsError(null);
      setLoadingContracts(false);
      return () => { active = false; };
    }

    if (isDemoMode && !isAuthenticated) {
      const demoContracts = DEMO_CONTRACTS[draft.projectId] || [];
      setContracts(demoContracts);
      setContractsError(null);
      if (draft.contractId && !demoContracts.some((contract) => contract.id === draft.contractId)) {
        onChange({ contractId: '', selectedItems: [] });
      }
      return () => { active = false; };
    }

    if (!isAuthenticated) {
      setContracts([]);
      setContractsError('Please sign in to load contracts.');
      setLoadingContracts(false);
      return () => { active = false; };
    }

    if (!isUuid(draft.projectId)) {
      setContracts([]);
      setContractsError('The selected project has an invalid identifier.');
      setLoadingContracts(false);
      onChange({ contractId: '', selectedItems: [] });
      return () => { active = false; };
    }

    setContracts([]);
    setContractsError(null);
    setLoadingContracts(true);

    api.getContracts(draft.projectId)
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setContracts(list);
        if (draft.contractId && !list.some((contract) => contract.id === draft.contractId)) {
          onChange({ contractId: '', selectedItems: [] });
        }
      })
      .catch((error: any) => {
        if (!active) return;
        setContracts([]);
        setContractsError(error?.message || 'Unable to load contracts. Please retry.');
        onChange({ contractId: '', selectedItems: [] });
      })
      .finally(() => {
        if (active) setLoadingContracts(false);
      });

    return () => { active = false; };
  }, [draft.projectId, isAuthenticated, isDemoMode, contractsAttempt]);

  const handleProjectChange = (projectId: string) => {
    onChange({ projectId, contractId: '', selectedItems: [] });
    setContracts([]);
    setContractsError(null);
  };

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
            onChange={(e) => handleProjectChange(e.target.value)}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={loadingProjects || (!isDemoMode && !isAuthenticated)}
          >
            <option value="">{loadingProjects ? 'Loading projects…' : 'Select a project'}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {projectsError && (
            <div role="alert" className="mt-2 flex items-center justify-between gap-2 text-xs text-red-700">
              <span>{projectsError}</span>
              {isAuthenticated && <button type="button" onClick={() => setProjectsAttempt((n) => n + 1)} className="font-semibold underline">Retry</button>}
            </div>
          )}
          {!loadingProjects && !projectsError && projects.length === 0 && (
            <p className="mt-2 text-xs text-slate-500">No projects are assigned to your account.</p>
          )}
        </div>

        {/* Contract Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contract Agreement</label>
          <select
            value={draft.contractId || ''}
            onChange={(e) => onChange({ contractId: e.target.value })}
            className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={!draft.projectId || loadingContracts || (!isDemoMode && !isAuthenticated)}
          >
            <option value="">{loadingContracts ? 'Loading contracts…' : 'Select a contract'}</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {contractsError && (
            <div role="alert" className="mt-2 flex items-center justify-between gap-2 text-xs text-red-700">
              <span>{contractsError}</span>
              {isAuthenticated && <button type="button" onClick={() => setContractsAttempt((n) => n + 1)} className="font-semibold underline">Retry</button>}
            </div>
          )}
          {!loadingContracts && !contractsError && draft.projectId && contracts.length === 0 && (
            <p className="mt-2 text-xs text-slate-500">No contracts are available for this project.</p>
          )}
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
