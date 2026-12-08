import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '@epc-billflow/shared';
import {
  HardHat,
  FileText,
  Building2,
  LayoutDashboard,
  CheckSquare,
  RotateCcw,
  Layers,
  LogIn,
  LogOut,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Button } from './ui/button';

export type NavTab =
  | 'wizard'
  | 'drafts'
  | 'returned'
  | 'approval_queue'
  | 'revision_diff'
  | 'dashboard_site'
  | 'dashboard_hq'
  | 'dashboard_mgmt';

interface NavbarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentTab, onSelectTab }) => {
  const { user, role, isAuthenticated, isDemoMode, authError, login, logout, switchRole, enterDemoMode } =
    useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [emailInput, setEmailInput] = useState(user?.email || 'rajesh.site@epcbillflow.com');
  const [passwordInput, setPasswordInput] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [localAuthErr, setLocalAuthErr] = useState<string | null>(null);

  const isHQUser =
    role === UserRole.HQ_APPROVER ||
    role === UserRole.ACCOUNTS_EXECUTIVE ||
    role === UserRole.COMPANY_ADMIN ||
    role === UserRole.MANAGEMENT;

  const dashboardTab: NavTab =
    role === UserRole.MANAGEMENT
      ? 'dashboard_mgmt'
      : isHQUser
      ? 'dashboard_hq'
      : 'dashboard_site';

  const isDashboardActive =
    currentTab === 'dashboard_hq' ||
    currentTab === 'dashboard_site' ||
    currentTab === 'dashboard_mgmt';

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingAuth(true);
    setLocalAuthErr(null);
    try {
      await login(emailInput.trim(), passwordInput, { strict: true });
      setAuthModalOpen(false);
      setPasswordInput('');
    } catch (err: any) {
      setLocalAuthErr(err?.message || 'Sign in failed. Verify credentials or backend status.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  return (
    <>
      {/* Global Top Navigation Header */}
      <header className="bg-slate-900 text-white px-3 sm:px-6 py-3 flex items-center justify-between gap-3 border-b border-slate-800 sticky top-0 z-40 shadow-sm">
        <div className="flex items-center space-x-2.5 shrink-0">
          <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center shadow-inner shrink-0">
            <HardHat className="h-5 w-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="font-bold text-sm sm:text-base tracking-tight text-white whitespace-nowrap">
                EPC BillFlow
              </span>
              <span className="text-[10px] bg-blue-500/30 text-blue-300 px-1.5 py-0.5 rounded font-mono font-semibold whitespace-nowrap">
                v2.0
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block whitespace-nowrap">
              Government EPC Measurement &amp; Approval System
            </p>
          </div>
        </div>

        {/* Desktop Nav Links (visible at xl / wide screens so tabs never wrap onto multiple lines) */}
        <nav className="hidden xl:flex items-center space-x-1">
          <button
            onClick={() => onSelectTab('wizard')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              currentTab === 'wizard'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            New RA Bill
          </button>
          <button
            onClick={() => onSelectTab('drafts')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              currentTab === 'drafts'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Offline Drafts
          </button>
          <button
            onClick={() => onSelectTab('returned')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              currentTab === 'returned'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Returned Revisions
          </button>
          <button
            onClick={() => onSelectTab('approval_queue')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              currentTab === 'approval_queue'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            HQ Approval Queue
          </button>
          <button
            onClick={() => onSelectTab('revision_diff')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              currentTab === 'revision_diff'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Revision Diff
          </button>
          <button
            onClick={() => onSelectTab(dashboardTab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              isDashboardActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            Dashboard
          </button>
        </nav>

        {/* Connection Mode Pill, Role Switcher & Auth Trigger */}
        <div className="flex items-center space-x-2 shrink-0">
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className={`hidden sm:inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors ${
              isAuthenticated
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300 hover:bg-emerald-900/60'
                : 'bg-amber-950/60 border-amber-700/70 text-amber-300 hover:bg-amber-900/60'
            }`}
            title={isAuthenticated ? 'Connected to live API' : 'Running with local offline demo fallback'}
          >
            {isAuthenticated ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>{isAuthenticated ? 'Live API' : 'Offline Demo'}</span>
          </button>

          <div className="flex items-center space-x-1.5 bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300">
            <span className="text-[11px] text-slate-400 font-medium hidden 2xl:inline">Role:</span>
            <select
              aria-label="Active User Role"
              value={role}
              onChange={(e) => switchRole(e.target.value as UserRole)}
              className="bg-transparent text-white text-xs font-medium focus:outline-none cursor-pointer max-w-[140px] sm:max-w-none"
            >
              <option value={UserRole.SITE_ENGINEER} className="bg-slate-800 text-white">
                Site Engineer
              </option>
              <option value={UserRole.HQ_APPROVER} className="bg-slate-800 text-white">
                HQ Approver
              </option>
              <option value={UserRole.MANAGEMENT} className="bg-slate-800 text-white">
                Management
              </option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            aria-label="Account and Connection Settings"
            className="inline-flex items-center space-x-1 bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs font-medium whitespace-nowrap"
          >
            {isAuthenticated ? (
              <>
                <LogOut className="h-3.5 w-3.5 text-slate-300" />
                <span className="hidden md:inline">Account</span>
              </>
            ) : (
              <>
                <LogIn className="h-3.5 w-3.5 text-blue-400" />
                <span className="hidden md:inline">Sign In</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Offline Demo Mode Banner */}
      {isDemoMode && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Offline Demo Mode:</strong> Active profile is{' '}
            <span className="font-semibold">{user?.fullName}</span>. IndexedDB drafts &amp; simulated
            workflows work locally without backend API calls.
          </span>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="text-blue-700 hover:text-blue-900 font-semibold underline whitespace-nowrap"
          >
            Connect Live Account
          </button>
        </div>
      )}

      {/* Tablet / Mobile Bottom Navigation Bar (All 6 Views Accessible) */}
      <nav className="xl:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40 flex items-center justify-around py-1.5 px-1 shadow-lg">
        <button
          onClick={() => onSelectTab('wizard')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-w-0 ${
            currentTab === 'wizard' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <FileText className="h-4 w-4 mb-0.5 shrink-0" />
          <span className="text-[10px] truncate">Wizard</span>
        </button>
        <button
          onClick={() => onSelectTab('drafts')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-w-0 ${
            currentTab === 'drafts' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <Building2 className="h-4 w-4 mb-0.5 shrink-0" />
          <span className="text-[10px] truncate">Drafts</span>
        </button>
        <button
          onClick={() => onSelectTab('returned')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-w-0 ${
            currentTab === 'returned' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <RotateCcw className="h-4 w-4 mb-0.5 shrink-0" />
          <span className="text-[10px] truncate">Returned</span>
        </button>
        <button
          onClick={() => onSelectTab('approval_queue')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-w-0 ${
            currentTab === 'approval_queue' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <CheckSquare className="h-4 w-4 mb-0.5 shrink-0" />
          <span className="text-[10px] truncate">HQ Queue</span>
        </button>
        <button
          onClick={() => onSelectTab('revision_diff')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-w-0 ${
            currentTab === 'revision_diff' ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <Layers className="h-4 w-4 mb-0.5 shrink-0" />
          <span className="text-[10px] truncate">Diff</span>
        </button>
        <button
          onClick={() => onSelectTab(dashboardTab)}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-w-0 ${
            isDashboardActive ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="h-4 w-4 mb-0.5 shrink-0" />
          <span className="text-[10px] truncate">Dashboard</span>
        </button>
      </nav>

      {/* Sign In / Session Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">EPC BillFlow Account &amp; API Session</h3>
                <p className="text-[11px] text-slate-500">
                  {isAuthenticated ? 'Signed in to live backend API' : 'Currently in Offline Demo Mode'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSignInSubmit} className="p-5 space-y-4">
              {user && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700">
                  <div className="font-semibold text-slate-900">{user.fullName}</div>
                  <div className="text-[11px] text-slate-500">
                    {user.email} • Role: <span className="font-mono">{user.role}</span>
                  </div>
                </div>
              )}

              {(localAuthErr || authError) && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2.5 text-xs">
                  {localAuthErr || authError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email or Mobile
                </label>
                <input
                  type="text"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="rajesh.site@epcbillflow.com"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Enter password"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    enterDemoMode();
                    setAuthModalOpen(false);
                  }}
                >
                  Use Offline Demo Mode
                </Button>
                <div className="flex items-center space-x-2">
                  {isAuthenticated && (
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        await logout();
                        enterDemoMode();
                        setAuthModalOpen(false);
                      }}
                    >
                      Sign Out
                    </Button>
                  )}
                  <Button type="submit" size="sm" variant="primary" disabled={submittingAuth}>
                    {submittingAuth ? 'Signing In…' : 'Sign In'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
