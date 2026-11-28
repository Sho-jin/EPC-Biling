import React, { useState, useEffect } from 'react';
import { WizardDraft, saveDraftToIDB, getDraftFromIDB } from '../../lib/idb';
import { Step1ProjectDetails } from './Step1ProjectDetails';
import { Step2BoqSelection } from './Step2BoqSelection';
import { Step3MeasurementBook } from './Step3MeasurementBook';
import { Step4DocumentsEvidence } from './Step4DocumentsEvidence';
import { Step5ReviewSubmit } from './Step5ReviewSubmit';
import { Button } from '../../components/ui/button';
import { BillType } from '@epc-billflow/shared';
import { ArrowRight, ArrowLeft, CheckCircle2 } from 'lucide-react';

const INITIAL_DRAFT: WizardDraft = {
  id: 'active-bill-draft',
  projectId: 'proj-mumbai-metro',
  contractId: 'cont-mmrda-2024-01',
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

export const WizardContainer: React.FC = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [draft, setDraft] = useState<WizardDraft>(INITIAL_DRAFT);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [submittedBill, setSubmittedBill] = useState<any | null>(null);

  // Load draft from IndexedDB on mount
  useEffect(() => {
    getDraftFromIDB('active-bill-draft').then((loaded) => {
      if (loaded) {
        setDraft(loaded);
        setLastSaved(new Date().toLocaleTimeString());
      }
    });
  }, []);

  // Autosave to IndexedDB on draft mutation
  const handleDraftChange = (updates: Partial<WizardDraft>) => {
    setDraft((prev) => {
      const merged = { ...prev, ...updates };
      saveDraftToIDB(merged).then(() => {
        setLastSaved(new Date().toLocaleTimeString());
      });
      return merged;
    });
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
          Bill <strong>{submittedBill.bill?.billNumber || 'RA/001'}</strong> has been assigned and locked under sequence control. The calculation snapshot is frozen and awaiting HQ Approver verification.
        </p>
        <div className="pt-4 flex justify-center space-x-3">
          <Button
            variant="primary"
            onClick={() => {
              setSubmittedBill(null);
              setCurrentStep(1);
              setDraft(INITIAL_DRAFT);
            }}
          >
            Create Another Bill Draft
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      {/* Wizard Header & Stepper */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
              5-Step Field Bill Creation Wizard
            </span>
          </div>
          {lastSaved && (
            <span className="text-[11px] text-slate-400 flex items-center space-x-1">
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
                onClick={() => setCurrentStep(s.step)}
                className={`py-2 px-1 text-center rounded-lg border transition-all ${
                  isCurrent
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm font-semibold'
                    : isCompleted
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-medium'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <div className="text-[10px] sm:text-xs">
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

      {/* Step Content */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 md:p-6 shadow-sm">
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
            onClick={() => setCurrentStep((prev) => Math.max(1, prev - 1))}
            className="flex items-center space-x-1.5 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Previous Step</span>
          </Button>

          {currentStep < 5 && (
            <Button
              variant="primary"
              onClick={() => setCurrentStep((prev) => Math.min(5, prev + 1))}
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
