import React from 'react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '@epc-billflow/shared';
import { HardHat, FileText, Building2, LayoutDashboard, CheckSquare, RotateCcw, Layers, LogOut, IndianRupee } from 'lucide-react';
import { NotificationCenter } from '../features/notifications/NotificationCenter';

export type NavTab =
  | 'wizard'
  | 'drafts'
  | 'returned'
  | 'approval_queue'
  | 'revision_diff'
  | 'payments'
  | 'dashboard_site'
  | 'dashboard_hq'
  | 'dashboard_mgmt';

  interface NavbarProps {
    currentTab: NavTab;
    onSelectTab: (tab: NavTab) => void;
    onOpenBillFromNotification: (billId: string) => void;
  }

export const Navbar: React.FC<NavbarProps> = ({ currentTab, onSelectTab, onOpenBillFromNotification }) => {
  const { user, logout } = useAuth();
  const role = user?.role;
  const isHQUser = role === UserRole.HQ_APPROVER || role === UserRole.ACCOUNTS_EXECUTIVE || role === UserRole.COMPANY_ADMIN || role === UserRole.MANAGEMENT || role === UserRole.SYSTEM_ADMIN;
  const dashboardTab: NavTab = role === UserRole.MANAGEMENT || role === UserRole.SYSTEM_ADMIN ? 'dashboard_mgmt' : isHQUser ? 'dashboard_hq' : 'dashboard_site';
  const isDashboardActive = currentTab === 'dashboard_hq' || currentTab === 'dashboard_site' || currentTab === 'dashboard_mgmt';

  const navItems: { tab: NavTab; label: string; icon: React.ReactNode }[] = [
    { tab: 'wizard', label: 'New RA Bill', icon: <FileText className="h-4 w-4" /> },
    { tab: 'drafts', label: 'My Drafts', icon: <Building2 className="h-4 w-4" /> },
    { tab: 'returned', label: 'Returned Revisions', icon: <RotateCcw className="h-4 w-4" /> },
    { tab: 'approval_queue', label: 'HQ Approval Queue', icon: <CheckSquare className="h-4 w-4" /> },
    { tab: 'revision_diff', label: 'Revision Diff', icon: <Layers className="h-4 w-4" /> },
    { tab: 'payments', label: 'Payments', icon: <IndianRupee className="h-4 w-4" /> },
  ];

  const handleLogout = async () => {
    await logout();
  };

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-3 py-3 text-white shadow-sm sm:px-6">
        <div className="flex shrink-0 items-center space-x-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 shadow-inner">
            <HardHat className="h-5 w-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-sm font-bold tracking-tight sm:text-base">EPC BillFlow</span>
              <span className="whitespace-nowrap rounded bg-blue-500/30 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-300">v2.0</span>
            </div>
            <p className="hidden whitespace-nowrap text-[11px] text-slate-400 sm:block">Government EPC Measurement &amp; Approval System</p>
          </div>
        </div>

        <nav className="hidden items-center space-x-1 xl:flex">
          {navItems.map((item) => (
            <button key={item.tab} onClick={() => onSelectTab(item.tab)} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${currentTab === item.tab ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
              {item.label}
            </button>
          ))}
          <button onClick={() => onSelectTab(dashboardTab)} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${isDashboardActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>Dashboard</button>
        </nav>

        <div className="flex min-w-0 items-center gap-2">
          <div className="hidden min-w-0 text-right sm:block">
            <div className="max-w-48 truncate text-xs font-semibold text-white">{user?.fullName}</div>
            <div className="text-[10px] text-slate-400">{user?.role}</div>
          </div>
          <NotificationCenter onOpenBill={onOpenBillFromNotification} />
          <button type="button" onClick={handleLogout} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
            <LogOut className="h-3.5 w-3.5" /><span>Sign Out</span>
          </button>
        </div>
      </header>

      <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-slate-200 bg-white px-1 py-1.5 shadow-lg xl:hidden">
        {[
          { tab: 'wizard' as NavTab, label: 'Bills', icon: <FileText className="h-4 w-4" /> },
          { tab: 'drafts' as NavTab, label: 'Drafts', icon: <Building2 className="h-4 w-4" /> },
          { tab: 'returned' as NavTab, label: 'Returned', icon: <RotateCcw className="h-4 w-4" /> },
          { tab: 'approval_queue' as NavTab, label: 'HQ Queue', icon: <CheckSquare className="h-4 w-4" /> },
          { tab: 'revision_diff' as NavTab, label: 'Diff', icon: <Layers className="h-4 w-4" /> },
          { tab: 'payments' as NavTab, label: 'Payments', icon: <IndianRupee className="h-4 w-4" /> },
          { tab: dashboardTab, label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        ].map((item, index) => (
          <button key={`${item.tab}-${index}`} onClick={() => onSelectTab(item.tab)} className={`flex min-w-0 flex-1 flex-col items-center justify-center py-1 ${currentTab === item.tab || (item.label === 'Dashboard' && isDashboardActive) ? 'font-semibold text-blue-600' : 'text-slate-500'}`}>
            {item.icon}<span className="truncate text-[10px]">{item.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
};
