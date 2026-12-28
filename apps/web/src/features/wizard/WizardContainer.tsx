import React, { useState, useEffect } from 'react';
import { WizardDraft, saveDraftToIDB, getDraftFromIDB } from '../../lib/idb';
import { api, ApiClient, isUuid } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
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
  const [preparingBill, setPreparingBill] = useState(false);
  const { isAuthenticated } = useAuth();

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

  const handleNextStep = async () => {
    if (preparingBill) return;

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

    if (currentStep === 2) {
      if (draft.selectedItems.length === 0) {
        setStepError('Select at least one BOQ item to record measurements in Step 3.');
        return;
      }

      // A real authenticated bill must exist on the server before measurements are entered.
      if (isAuthenticated) {
        if (!ApiClient.getToken() || !isUuid(draft.projectId) || !isUuid(draft.contractId)) {
          setStepError('A valid authenticated project and contract are required before recording measurements.');
          return;
        }

        setPreparingBill(true);
        setStepError(null);
        try {
          let billId = draft.serverBillId;
          if (!billId || !isUuid(billId)) {
            const created = await api.createDraftBill({
              projectId: draft.projectId,
              contractId: draft.contractId,
              billType: draft.billType,
              billingPeriodStart: draft.billingPeriodStart,
              billingPeriodEnd: draft.billingPeriodEnd,
              billDate: draft.billDate,
            });
            billId = created?.bill?.id;
            if (billId && isUuid(billId)) {
              // Persist the server ID immediately so a later network failure cannot create a duplicate bill on retry.
              const createdDraft: WizardDraft = { ...draft, serverBillId: billId, updatedAt: new Date().toISOString() };
              setDraft(createdDraft);
              await saveDraftToIDB(createdDraft);
            }
          }
          if (!billId || !isUuid(billId)) {
            throw new Error('The server did not return a valid bill ID. The draft was not advanced.');
          }

          const details = await api.getBillDetails(billId);
          const serverItems: any[] = details?.items || [];
          if (serverItems.length === 0) {
            throw new Error('The server bill has no BOQ bill items. Check the contract BOQ before continuing.');
          }

          const syncedItems = draft.selectedItems.map((item) => ({ ...item, measurements: [...item.measurements] }));
          for (let itemIndex = 0; itemIndex < draft.selectedItems.length; itemIndex += 1) {
            const localItem = draft.selectedItems[itemIndex];
            const serverItem = serverItems.find((item) =>
              String(item.boq_item_id || item.boqItemId) === String(localItem.boqItemId)
            );
            if (!serverItem?.id) {
              throw new Error(`BOQ item ${localItem.itemNo} was not found in the server bill. Recheck the selected contract BOQ.`);
            }

            const serverMeasurements = Array.isArray(serverItem.measurements) ? serverItem.measurements : [];
            const measurements: WizardDraft['selectedItems'][number]['measurements'] = serverMeasurements.map((m: any) => ({
              id: m.id,
              sign: Number(m.sign),
              description: m.description || '',
              chainageOrLocation: m.chainage_or_location ?? m.chainageOrLocation ?? '',
              numberUnits: Number(m.number_units ?? m.numberUnits ?? 1),
              length: m.length == null ? undefined : Number(m.length),
              width: m.width == null ? undefined : Number(m.width),
              heightOrDepth: (m.height_or_depth ?? m.heightOrDepth) == null ? undefined : Number(m.height_or_depth ?? m.heightOrDepth),
              calculatedQty: Number(m.calculated_qty ?? m.calculatedQty ?? 0),
              formulaTemplate: m.formula_template ?? m.formulaTemplate,
              rowVersion: Number(m.row_version ?? m.rowVersion ?? 1),
            }));
            const knownMeasurementIds = new Set(measurements.map((measurement) => measurement.id));
            const migratedMeasurementsByLocalId = new Map<string, WizardDraft['selectedItems'][number]['measurements'][number]>();

            // Migrate local-only rows from drafts created before server drafts were created at Step 3.
            // Persist after every successful row so a retry can continue without duplicating completed rows.
            for (const localMeasurement of localItem.measurements) {
              if (knownMeasurementIds.has(localMeasurement.id)) continue;
              const saved: any = await api.postMeasurement(serverItem.id, {
                sign: localMeasurement.sign,
                description: localMeasurement.description,
                chainageOrLocation: localMeasurement.chainageOrLocation,
                numberUnits: localMeasurement.numberUnits,
                length: localMeasurement.length,
                width: localMeasurement.width,
                heightOrDepth: localMeasurement.heightOrDepth,
                formulaTemplate: localMeasurement.formulaTemplate,
              });
              const syncedMeasurement = {
                ...localMeasurement,
                id: saved.id,
                rowVersion: Number(saved.rowVersion ?? saved.row_version ?? 1),
                calculatedQty: Number(saved.calculatedQty ?? saved.calculated_qty ?? localMeasurement.calculatedQty),
              };
              measurements.push(syncedMeasurement);
              knownMeasurementIds.add(syncedMeasurement.id);
              migratedMeasurementsByLocalId.set(localMeasurement.id, syncedMeasurement);
              const partiallyMigratedRows = localItem.measurements.map((localRow) =>
                migratedMeasurementsByLocalId.get(localRow.id) || measurements.find((serverRow) => serverRow.id === localRow.id) || localRow
              );
              syncedItems[itemIndex] = {
                ...localItem,
                serverBillItemId: serverItem.id,
                measurements: partiallyMigratedRows,
              };
              const partialDraft: WizardDraft = {
                ...draft,
                serverBillId: billId,
                selectedItems: syncedItems,
                updatedAt: new Date().toISOString(),
              };
              setDraft(partialDraft);
              await saveDraftToIDB(partialDraft);
            }

            syncedItems[itemIndex] = {
              ...localItem,
              serverBillItemId: serverItem.id,
              partRatePct: Number(serverItem.part_rate_pct ?? serverItem.partRatePct ?? localItem.partRatePct),
              previousCumulativeQty: Number(serverItem.previous_qty ?? serverItem.previousCumulativeQty ?? localItem.previousCumulativeQty),
              measurements,
            };
          }


          const nextDraft: WizardDraft = {
            ...draft,
            serverBillId: billId,
            serverRevisionId: details?.currentRevision?.id || details?.current_revision_id || draft.serverRevisionId,
            billNumber: details?.bill?.bill_number || details?.bill?.billNumber || draft.billNumber,
            selectedItems: syncedItems,
            updatedAt: new Date().toISOString(),
          };
          setDraft(nextDraft);
          await saveDraftToIDB(nextDraft);
        } catch (error: any) {
          setStepError(error?.message || 'Could not prepare the server bill. Your local draft has been preserved.');
          return;
        } finally {
          setPreparingBill(false);
        }
      }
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
                disabled={s.step > currentStep || preparingBill}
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
              disabled={preparingBill}
              className="flex items-center space-x-1.5 text-xs"
            >
              <span>{preparingBill ? 'Preparing server bill…' : 'Next Step'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
