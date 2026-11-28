import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '@epc-billflow/shared';
import {
  TrendingUp,
  Clock,
  CheckCircle,
  Building,
  CreditCard,
  DollarSign,
} from 'lucide-react';

export const DashboardsView: React.FC = () => {
  const { role } = useAuth();

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          {role === UserRole.MANAGEMENT
            ? 'Executive Financial & Contract Dashboard'
            : role === UserRole.HQ_APPROVER
            ? 'HQ Billing & Approval Pipeline Dashboard'
            : 'Site Execution & Bill Preparation Dashboard'}
        </h2>
        <p className="text-xs text-slate-500">
          Real-time tracking of contract execution, pending approval queues, and client receivables.
        </p>
      </div>

      {/* Top Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>Total Contract Value</span>
            <Building className="h-4 w-4 text-slate-400" />
          </div>
          <div className="text-xl font-bold text-slate-900">₹173.50 Cr</div>
          <div className="text-[11px] text-emerald-600 mt-1 font-medium">3 Active Contracts</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>Executed Work (MB)</span>
            <TrendingUp className="h-4 w-4 text-blue-500" />
          </div>
          <div className="text-xl font-bold text-blue-600">₹42.80 Cr</div>
          <div className="text-[11px] text-slate-500 mt-1">24.6% Physical Progress</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>HQ Approved Bills</span>
            <CheckCircle className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-xl font-bold text-emerald-600">₹35.00 Cr</div>
          <div className="text-[11px] text-emerald-600 mt-1 font-medium">91% Approval Ratio</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span>Pending Client Receivable</span>
            <DollarSign className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-xl font-bold text-amber-600">₹3.80 Cr</div>
          <div className="text-[11px] text-amber-700 mt-1 font-medium">Outstanding Balance</div>
        </div>
      </div>

      {/* Ageing & Verification Buckets */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
            <Clock className="h-4 w-4 text-blue-600" />
            <span>HQ Bill Verification Ageing Buckets</span>
          </h3>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-slate-700 font-medium mb-1">
                <span>0–7 Days (Fresh Submissions)</span>
                <span className="font-mono font-bold text-emerald-600">₹10.20 L (1 bill)</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div className="bg-emerald-500 h-2 rounded-full w-[25%]"></div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-700 font-medium mb-1">
                <span>8–15 Days (Verification Active)</span>
                <span className="font-mono font-bold text-amber-600">₹48.50 L (1 bill)</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div className="bg-amber-500 h-2 rounded-full w-[45%]"></div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-700 font-medium mb-1">
                <span>16–30 Days (Pending Final Sign-Off)</span>
                <span className="font-mono font-bold text-rose-600">₹1.82 Cr (1 bill)</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div className="bg-rose-500 h-2 rounded-full w-[30%]"></div>
              </div>
            </div>
          </div>
        </div>

        {/* Financial Flow S-Curve Overview */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
            <CreditCard className="h-4 w-4 text-emerald-600" />
            <span>Government Works Cash Flow Reconciliation</span>
          </h3>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between p-2 rounded bg-slate-50">
              <span className="text-slate-600">Cumulative Certified Billed:</span>
              <span className="font-mono font-bold text-slate-800">₹38,50,00,000</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-emerald-50 text-emerald-900">
              <span>Department Disbursements Received:</span>
              <span className="font-mono font-bold">₹31,20,00,000</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-rose-50 text-rose-900">
              <span>Withheld Retentions & Security Deposit (5%):</span>
              <span className="font-mono font-bold">₹1,92,50,000</span>
            </div>
            <div className="flex justify-between p-2.5 rounded bg-blue-50 border border-blue-200 font-bold text-blue-900">
              <span>Net Receivable in 30-Day Cycle:</span>
              <span className="font-mono text-sm">₹3,80,00,000</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
