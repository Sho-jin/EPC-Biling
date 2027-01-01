import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/LoginPage';
import { Navbar, NavTab } from './components/Navbar';
import { WizardContainer } from './features/wizard/WizardContainer';
import { DraftsListView } from './features/drafts/DraftsListView';
import { ReturnedBillsView } from './features/returned/ReturnedBillsView';
import { ApprovalQueueView } from './features/hq-review/ApprovalQueueView';
import { RevisionDiffView } from './features/hq-review/RevisionDiffView';
import { DashboardsView } from './features/dashboards/DashboardsView';
import { PaymentsWorkspace } from './features/payments/PaymentsWorkspace';
import { WizardDraft, saveDraftToIDB } from './lib/idb';
import { BillType } from '@epc-billflow/shared';

function AppContent() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavTab>('wizard');
  const [activeDraft, setActiveDraft] = useState<WizardDraft | null>(null);
  const [paymentsBillId, setPaymentsBillId] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentTab]);

  const handleSelectDraft = (draft: WizardDraft) => {
    setActiveDraft(draft);
    setCurrentTab('wizard');
  };

  const handleCreateNewDraft = () => {
    const freshDraft: WizardDraft = {
      id: `draft-${Date.now()}`,
      projectId: '',
      contractId: '',
      billType: BillType.RA,
      billingPeriodStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1)
        .toISOString()
        .slice(0, 10),
      billingPeriodEnd: new Date().toISOString().slice(0, 10),
      billDate: new Date().toISOString().slice(0, 10),
      selectedItems: [],
      documents: [],
      updatedAt: new Date().toISOString(),
    };
    setActiveDraft(freshDraft);
    setCurrentTab('wizard');
  };

  const handleStartRevision = async (bill: any) => {
    const nextRev = (bill.revisionNumber ?? 0) + 1;
    const revDraft: WizardDraft = {
      id: `rev-${bill.billId}-${nextRev}`,
      serverBillId: bill.billId,
      billNumber: bill.billNumber,
      revisionNumber: nextRev,
      correctionNote: bill.correctionNote,
      projectId: bill.projectId || 'aaaa1111-1111-4111-8111-111111111111',
      contractId: bill.contractId || 'cccc1111-1111-4111-8111-111111111111',
      billType: bill.billType || BillType.RA,
      billingPeriodStart: bill.billingPeriodStart || '2026-11-01',
      billingPeriodEnd: bill.billingPeriodEnd || '2026-11-30',
      billDate: new Date().toISOString().slice(0, 10),
      selectedItems: (bill.items || []).map((item: any) => ({
        boqItemId: item.boqItemId,
        itemNo: item.itemNo,
        description: item.description,
        unit: item.unit,
        contractRate: Number(item.contractRate || 0),
        partRatePct: Number(item.partRatePct ?? 100),
        previousCumulativeQty: Number(item.previousCumulativeQty || 0),
        measurements: item.measurements || [
          {
            id: `meas-cloned-${Date.now()}-${item.boqItemId}`,
            sign: 1,
            description: 'Cloned from prior revision',
            chainageOrLocation: 'Pier P12',
            numberUnits: 1,
            length: Number(item.currentQty || 1),
            width: 1,
            heightOrDepth: 1,
            calculatedQty: Number(item.currentQty || 0),
            formulaTemplate: 'L*W*H',
            rowVersion: 1,
          },
        ],
      })),
      documents: (bill.documents || []).map((doc: any) => ({
        id: doc.id,
        documentType: doc.documentType,
        fileName: doc.fileName,
        fileSize: doc.fileSize,
        syncStatus: 'SYNCED' as const,
      })),
      updatedAt: new Date().toISOString(),
    };
    await saveDraftToIDB(revDraft);
    setActiveDraft(revDraft);
    setCurrentTab('wizard');
  };

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm text-slate-600">Checking your secure session…</div>;
  }

  if (!isAuthenticated || !user) return <LoginPage />;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col pb-20 xl:pb-6 selection:bg-blue-100 selection:text-blue-900">
      <Navbar
        currentTab={currentTab}
        onSelectTab={(tab) => setCurrentTab(tab)}
        onOpenBillFromNotification={(billId) => { setPaymentsBillId(billId); setCurrentTab('payments'); }}
      />

      <main className="flex-1 w-full">
        {currentTab === 'wizard' && (
          <WizardContainer
            key={activeDraft?.id || 'active-bill-draft'}
            initialDraft={activeDraft}
            onNavigateTab={setCurrentTab}
          />
        )}
        {currentTab === 'drafts' && (
          <DraftsListView
            onSelectDraft={handleSelectDraft}
            onCreateNew={handleCreateNewDraft}
          />
        )}
        {currentTab === 'returned' && (
          <ReturnedBillsView onStartRevision={handleStartRevision} />
        )}
        {currentTab === 'approval_queue' && <ApprovalQueueView />}
        {currentTab === 'revision_diff' && <RevisionDiffView />}
        {currentTab === 'payments' && <PaymentsWorkspace key={paymentsBillId || 'all-payments'} initialBillId={paymentsBillId} />}
        {(currentTab === 'dashboard_hq' ||
          currentTab === 'dashboard_site' ||
          currentTab === 'dashboard_mgmt') && <DashboardsView onOpenPayments={(billId) => { setPaymentsBillId(billId); setCurrentTab('payments'); }} />}
      </main>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
