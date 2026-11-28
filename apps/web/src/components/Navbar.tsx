import React from 'react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '@epc-billflow/shared';
import {
  HardHat,
  FileText,
  Building2,
  LayoutDashboard,
  CheckSquare,
  RotateCcw,
} from 'lucide-react';

export type NavTab =
  | 'wizard'
  | 'drafts'
  | 'returned'
  | 'approval_queue'
  | 'dashboard_site'
  | 'dashboard_hq'
  | 'dashboard_mgmt';

interface NavbarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentTab, onSelectTab }) => {
  const { role, switchRole } = useAuth();

  const isHQUser =
    role === UserRole.HQ_APPROVER ||
    role === UserRole.ACCOUNTS_EXECUTIVE ||
    role === UserRole.COMPANY_ADMIN ||
    role === UserRole.MANAGEMENT;

  return (
    <>
      {/* Desktop / Global Top Navigation Header */}
      <header className="bg-slate-900 text-white px-4 md:px-8 py-3.5 flex items-center justify-between border-b border-slate-800 sticky top-0 z-40 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center shadow-inner">
            <HardHat className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-base tracking-tight text-white">EPC BillFlow</span>
              <span className="text-[10px] bg-blue-500/30 text-blue-300 px-1.5 py-0.5 rounded font-mono font-semibold">
                v2.0
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Government EPC Measurement & Approval System
            </p>
          </div>
        </div>

        {/* Desktop HQ Links */}
        <nav className="hidden md:flex items-center space-x-1">
          <button
            onClick={() => onSelectTab('wizard')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentTab === 'wizard'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            New RA Bill
          </button>
          <button
            onClick={() => onSelectTab('drafts')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentTab === 'drafts'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Offline Drafts
          </button>
          <button
            onClick={() => onSelectTab('returned')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentTab === 'returned'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Returned Revisions
          </button>
          <button
            onClick={() => onSelectTab('approval_queue')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentTab === 'approval_queue'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            HQ Approval Queue
          </button>
          <button
            onClick={() => onSelectTab('dashboard_hq')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentTab === 'dashboard_hq' || currentTab === 'dashboard_site' || currentTab === 'dashboard_mgmt'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Dashboards
          </button>
        </nav>

        {/* Role Switcher & User Pill */}
        <div className="flex items-center space-x-2">
          <div className="flex items-center space-x-1.5 bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300">
            <span className="text-[11px] text-slate-400 font-medium hidden lg:inline">Role:</span>
            <select
              value={role}
              onChange={(e) => switchRole(e.target.value as UserRole)}
              className="bg-transparent text-white text-xs font-medium focus:outline-none cursor-pointer"
            >
              <option value={UserRole.SITE_ENGINEER} className="bg-slate-800 text-white">
                Site Engineer (Mobile)
              </option>
              <option value={UserRole.HQ_APPROVER} className="bg-slate-800 text-white">
                HQ Approver (Desktop)
              </option>
              <option value={UserRole.MANAGEMENT} className="bg-slate-800 text-white">
                Management (Executive)
              </option>
            </select>
          </div>
        </div>
      </header>

      {/* Mobile-First Bottom Navigation Bar (Visible on mobile/tablet) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-50 flex items-center justify-around py-2 px-1 shadow-lg">
        <button
          onClick={() => onSelectTab('wizard')}
          className={`flex flex-col items-center justify-center flex-1 py-1 ${
            currentTab === 'wizard' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <FileText className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Bill Wizard</span>
        </button>
        <button
          onClick={() => onSelectTab('drafts')}
          className={`flex flex-col items-center justify-center flex-1 py-1 ${
            currentTab === 'drafts' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <Building2 className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Drafts</span>
        </button>
        <button
          onClick={() => onSelectTab('returned')}
          className={`flex flex-col items-center justify-center flex-1 py-1 ${
            currentTab === 'returned' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <RotateCcw className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Returned</span>
        </button>
        <button
          onClick={() => onSelectTab('approval_queue')}
          className={`flex flex-col items-center justify-center flex-1 py-1 ${
            currentTab === 'approval_queue' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <CheckSquare className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">HQ Queue</span>
        </button>
        <button
          onClick={() => onSelectTab(isHQUser ? 'dashboard_hq' : 'dashboard_site')}
          className={`flex flex-col items-center justify-center flex-1 py-1 ${
            currentTab === 'dashboard_hq' || currentTab === 'dashboard_site'
              ? 'text-blue-600 font-semibold'
              : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="h-5 w-5 mb-0.5" />
          <span className="text-[10px]">Dashboard</span>
        </button>
      </nav>
    </>
  );
};
