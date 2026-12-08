import React, { useState, useEffect } from 'react';
import { WizardDraft, saveDraftToIDB, getDraftFromIDB } from '../../lib/idb';
import { Step1ProjectDetails } from './Step1ProjectDetails';
import { Step2BoqSelection } from './Step2BoqSelection';
import { Step3MeasurementBook } from './Step3MeasurementBook';
import { Step4DocumentsEvidence } from './Step4DocumentsEvidence';
import { Step5ReviewSubmit } from './Step5ReviewSubmit';
import { Button } from '../../components/ui/button';
import { BillType } from '@epc-billflow/shared';
import { DEMO_PROJECTS, DEMO_CONTRACTS } from '../../lib/demo-data';
import { NavTab } from '../../components/Navbar';
import { ArrowRight, ArrowLeft, CheckCircle2, AlertTriangle, RotateCcw } from 'lucide-react';

const DEFAULT_PROJECT_ID = DEMO_PROJECTS[0].id;
const DEFAULT_CONTRACT_ID = DEMO_CONTRACTS[DEFAULT_PROJECT_ID][0].id;

export const INITIAL_DRAFT: WizardDraft = {
  id: 'active-bill-draft',
  projectId: DEFAULT_PROJECT_ID,
  contractId: DEFAULT_CONTRACT_ID,
  billType: BillType.RA,
  billingPeriodStart: '2026-11-01',
  billingPeriodEnd: '2026-11-30',
  billDate: '2026-11-29',
  selectedItems: [],
  documents: [],
  updatedAt: new Date().toISOString(),
};

const STEPS = [
  { step: 1, title: 'Project & Scope' },
  { step: 2, title: 'BOQ Selection' },
  { step: 3, title: 'Measurement Book' },
  { step: 4, title: 'Documents' },
  { step: 5, title: 'Review & Submit' },
];

interface WizardContainerProps {
  initialDraft?: WizardDraft | null;
  onNavigateTab?: (tab: NavTab) => void;
}

export const WizardContainer: React.FC<WizardContainerProps> = ({
  initialDraft,
  onNavigateTab,
}) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [draft, setDraft] = useState<WizardDraft>(initialDraft || INITIAL_DRAFT);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [submittedBill, setSubmittedBill] = useState<any | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);

  // Load draft from IndexedDB on mount unless an explicit initialDraft was provided
  useEffect(() => {
    if (initialDraft) {
      setDraft(initialDraft);
      setLastSaved(new Date(initialDraft.updatedAt || Date.now()).toLocaleTimeString());
      return;
    }
    getDraftFromIDB('active-bill-draft').then((loaded) => {
      if (loaded) {
        // Migrate legacy non-UUID demo placeholders cleanly
        const migrated: WizardDraft = {
          ...loaded,
          projectId:
            loaded.projectId === 'proj-mumbai-metro' ? DEFAULT_PROJECT_ID : loaded.projectId,
          contractId:
            loaded.contractId === 'cont-mmrda-2024-01' ? DEFAULT_CONTRACT_ID : loaded.contractId,
        };
        setDraft(migrated);
        setLastSaved(new Date().toLocaleTimeString());
      }
    });
  }, [initialDraft]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentStep]);

  const handleDraftChange = (updates: Partial<WizardDraft>) => {
    setStepError(null);
    setDraft((prev) => {
      const merged = { ...prev, ...updates };
      saveDraftToIDB(merged).then(() => {
        setLastSaved(new Date().toLocaleTimeString());
      });
      return merged;
    });
  };

  const handleNextStep = () => {
    if (currentStep === 1) {
      if (!draft.projectId || !draft.contractId) {
        setStepError('Please select both a Project Scope and a Contract Agreement before continuing.');
        return;
      }
      if (!draft.billingPeriodStart || !draft.billingPeriodEnd || !draft.billDate) {
        setStepError('Please provide Billing Period Start, Period End, and Bill Certification Date.');
        return;
      }
      if (draft.billingPeriodStart > draft.billingPeriodEnd) {
        setStepError('Billing Period Start cannot be after Period End.');
        return;
      }
    }
    if (currentStep === 2 && draft.selectedItems.length === 0) {
      setStepError('Select at least one BOQ item to record measurements in Step 3.');
      return;
    }
    setStepError(null);
    setCurrentStep((prev) => Math.min(5, prev + 1));
  };

  const handleSubmissionSuccess = (result: any) => {
    setSubmittedBill(result);
  };

  if (submittedBill) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4 text-center space-y-4">
        <div className="h-16 w-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-sm">
          <CheckCircle2 className="h-10 w-10" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          RA Bill Submitted Successfully to HQ Review Queue!
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Bill <strong>{submittedBill.bill?.billNumber || submittedBill.bill?.bill_number || 'RA/006'}</strong> has been assigned and locked under sequence control. The calculation snapshot is frozen and awaiting HQ Approver verification.
        </p>
        <div className="pt-4 flex flex-wrap justify-center gap-3">
          {onNavigateTab && (
            <Button variant="outline" onClick={() => onNavigateTab('approval_queue')}>
              View in HQ Approval Queue
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() => {
              setSubmittedBill(null);
              setCurrentStep(1);
              setDraft({
                ...INITIAL_DRAFT,
                id: `draft-${Date.now()}`,
                updatedAt: new Date().toISOString(),
              });
            }}
          >
            Create Another Bill Draft
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
      {/* Returned Revision Context Banner */}
      {(draft.revisionNumber || draft.correctionNote) && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-xs text-amber-950 flex items-start space-x-3 shadow-xs">
          <RotateCcw className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              Editing {draft.billNumber || 'Returned Bill'} — Revision {draft.revisionNumber ?? 1}
            </div>
            {draft.correctionNote && <p className="mt-1 text-amber-900">{draft.correctionNote}</p>}
          </div>
        </div>
      )}

      {/* Wizard Header & Stepper */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
              5-Step Field Bill Creation Wizard
            </span>
          </div>
          {lastSaved && (
            <span className="text-[11px] text-slate-500 flex items-center space-x-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block"></span>
              <span>Autosaved to IndexedDB ({lastSaved})</span>
            </span>
          )}
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
          {STEPS.map((s) => {
            const isCompleted = currentStep > s.step;
            const isCurrent = currentStep === s.step;

            return (
              <button
                key={s.step}
                onClick={() => {
                  setStepError(null);
                  setCurrentStep(s.step);
                }}
                className={`py-2 px-1 text-center rounded-lg border transition-all ${
                  isCurrent
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm font-semibold'
                    : isCompleted
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-medium'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <div className="text-[10px] sm:text-xs whitespace-nowrap">
                  {isCompleted ? `✓ Step ${s.step}` : `Step ${s.step}`}
                </div>
                <div className="text-[11px] sm:text-xs font-medium truncate hidden sm:block">
                  {s.title}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {stepError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs flex items-center space-x-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{stepError}</span>
        </div>
      )}

      {/* Step Content */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 md:p-6 shadow-sm">
        {currentStep === 1 && <Step1ProjectDetails draft={draft} onChange={handleDraftChange} />}
        {currentStep === 2 && <Step2BoqSelection draft={draft} onChange={handleDraftChange} />}
        {currentStep === 3 && <Step3MeasurementBook draft={draft} onChange={handleDraftChange} />}
        {currentStep === 4 && <Step4DocumentsEvidence draft={draft} onChange={handleDraftChange} />}
        {currentStep === 5 && (
          <Step5ReviewSubmit draft={draft} onSubmitSuccess={handleSubmissionSuccess} />
        )}

        {/* Stepper Footer Controls */}
        <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between">
          <Button
            variant="outline"
            disabled={currentStep === 1}
            onClick={() => {
              setStepError(null);
              setCurrentStep((prev) => Math.max(1, prev - 1));
            }}
            className="flex items-center space-x-1.5 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Previous Step</span>
          </Button>

          {currentStep < 5 && (
            <Button
              variant="primary"
              onClick={handleNextStep}
              className="flex items-center space-x-1.5 text-xs"
            >
              <span>Next Step</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
