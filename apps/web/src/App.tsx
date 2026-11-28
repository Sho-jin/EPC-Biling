import { useState } from 'react';
import { AuthProvider } from './context/AuthContext';
import { Navbar, NavTab } from './components/Navbar';
import { WizardContainer } from './features/wizard/WizardContainer';
import { DraftsListView } from './features/drafts/DraftsListView';
import { ReturnedBillsView } from './features/returned/ReturnedBillsView';
import { ApprovalQueueView } from './features/hq-review/ApprovalQueueView';
import { DashboardsView } from './features/dashboards/DashboardsView';
import { WizardDraft } from './lib/idb';

function AppContent() {
  const [currentTab, setCurrentTab] = useState<NavTab>('wizard');
  const [activeDraft, setActiveDraft] = useState<WizardDraft | null>(null);

  const handleSelectDraft = (draft: WizardDraft) => {
    setActiveDraft(draft);
    setCurrentTab('wizard');
  };

  const handleStartRevision = (_bill: any) => {
    setCurrentTab('wizard');
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col pb-16 md:pb-6 selection:bg-blue-100 selection:text-blue-900">
      <Navbar currentTab={currentTab} onSelectTab={(tab) => setCurrentTab(tab)} />

      <main className="flex-1 w-full">
        {currentTab === 'wizard' && <WizardContainer key={activeDraft?.id || 'new'} />}
        {currentTab === 'drafts' && (
          <DraftsListView
            onSelectDraft={handleSelectDraft}
            onCreateNew={() => {
              setActiveDraft(null);
              setCurrentTab('wizard');
            }}
          />
        )}
        {currentTab === 'returned' && (
          <ReturnedBillsView onStartRevision={handleStartRevision} />
        )}
        {currentTab === 'approval_queue' && <ApprovalQueueView />}
        {(currentTab === 'dashboard_hq' ||
          currentTab === 'dashboard_site' ||
          currentTab === 'dashboard_mgmt') && <DashboardsView />}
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
