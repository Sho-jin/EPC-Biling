import React, { useEffect, useState } from 'react';
import { api, DashboardData } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '@epc-billflow/shared';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import {
  RefreshCw,
  FileDown,
  FileSpreadsheet,
  LayoutDashboard,
} from 'lucide-react';

function downloadTextAsFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const DashboardsView: React.FC<{ onOpenPayments?: (billId: string) => void }> = ({ onOpenPayments }) => {
  const { isAuthenticated, user } = useAuth();
  const canManagePayments = [
    UserRole.ACCOUNTS_EXECUTIVE,
    UserRole.HQ_APPROVER,
    UserRole.COMPANY_ADMIN,
    UserRole.MANAGEMENT,
  ].includes(user?.role as UserRole);
  const [metrics, setMetrics] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);


  const loadMetrics = async () => {
    setLoading(true);
    setNotice(null);
    if (!isAuthenticated) {
      setMetrics(null);
      setNotice('Please sign in to view live dashboard data.');
      setLoading(false);
      return;
    }
    try {
      const data = await api.getDashboard();
      setMetrics(data);
    } catch (err: any) {
      setMetrics(null);
      setNotice(err?.message || 'Live dashboard data is currently unavailable. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, [isAuthenticated]);

  const handleExportPdf = async (bill: any) => {
    if (isAuthenticated && !String(bill.billId).startsWith('bill-')) {
      try {
        await api.exportBillPdf(bill.billId, `${bill.billNumber}_Abstract.pdf`);
        return;
      } catch {
        // fallback below
      }
    }
    const abstractText = [
      `EPC BILLFLOW — RA BILL ABSTRACT`,
      `Bill Number: ${bill.billNumber} (Rev ${bill.revisionNumber ?? 0})`,
      `Project: ${bill.projectName}`,
      `Status: ${bill.status}`,
      `Net Certified Payable: INR ${Number(bill.netPayableAmount || 0).toFixed(2)}`,
      `Paid So Far: INR ${Number(bill.paidAmount || 0).toFixed(2)}`,
    ].join('\n');
    downloadTextAsFile(abstractText, `${String(bill.billNumber).replace(/\//g, '_')}_Abstract.txt`, 'text/plain');
  };

  const handleExportExcel = async (bill: any) => {
    if (isAuthenticated && !String(bill.billId).startsWith('bill-')) {
      try {
        await api.exportBillExcel(bill.billId, `${bill.billNumber}_Sheet.xlsx`);
        return;
      } catch {
        // fallback below
      }
    }
    const csvRows = [
      ['Bill Number', 'Revision', 'Project', 'Status', 'Net Payable (INR)', 'Paid (INR)'],
      [
        bill.billNumber,
        `Rev ${bill.revisionNumber ?? 0}`,
        `"${bill.projectName}"`,
        bill.status,
        Number(bill.netPayableAmount || 0).toFixed(2),
        Number(bill.paidAmount || 0).toFixed(2),
      ],
    ]
      .map((r) => r.join(','))
      .join('\n');
    downloadTextAsFile(csvRows, `${String(bill.billNumber).replace(/\//g, '_')}_Sheet.csv`, 'text/csv');
  };



  if (loading && !metrics) {
    return (
      <div className="max-w-6xl mx-auto p-4 md:p-6">
        <p className="text-sm text-slate-600">Loading dashboard…</p>
      </div>
    );
  }

  const recentBills: any[] = metrics?.recentBills || [];
  const ageing = metrics?.ageingBuckets || { '0-7': 0, '8-15': 0, '16-30': 0, '30+': 0 };

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
            <LayoutDashboard className="h-5 w-5 text-blue-600" />
            <span>HQ &amp; Executive Billing Dashboard</span>
          </h2>
          <p className="text-xs text-slate-500">
            Real-time bill certification pipeline, SLA ageing buckets, exports, and partial payment ledger.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={loadMetrics} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {notice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 rounded-lg text-xs">
          {notice}
        </div>
      )}

      {metrics && (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Bills</h3>
              <p className="text-2xl font-bold text-slate-900 mt-1 font-mono">
                {metrics.totalBills ?? 0}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Pending Approvals
              </h3>
              <p className="text-2xl font-bold text-amber-700 mt-1 font-mono">
                {metrics.pendingApprovals ?? 0}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Overdue (&gt;15 Days)
              </h3>
              <p className="text-2xl font-bold text-rose-600 mt-1 font-mono">
                {metrics.overdueBills ?? 0}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Paid / Certified
              </h3>
              <p className="text-lg font-bold text-emerald-700 mt-1 font-mono whitespace-nowrap">
                ₹{Number(metrics.totalPaid || 0).toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono whitespace-nowrap">
                of ₹{Number(metrics.totalCertifiedPayable || 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Ageing Buckets */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
              Pending Approval SLA Ageing Buckets
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex justify-between items-center">
                <span className="font-medium text-emerald-900">0–7 Days</span>
                <span className="font-mono font-bold text-emerald-700">{ageing['0-7'] ?? 0}</span>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex justify-between items-center">
                <span className="font-medium text-amber-900">8–15 Days</span>
                <span className="font-mono font-bold text-amber-700">{ageing['8-15'] ?? 0}</span>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 flex justify-between items-center">
                <span className="font-medium text-rose-900">16–30 Days</span>
                <span className="font-mono font-bold text-rose-700">{ageing['16-30'] ?? 0}</span>
              </div>
              <div className="bg-rose-100 border border-rose-300 rounded-lg p-3 flex justify-between items-center">
                <span className="font-medium text-rose-950">30+ Days</span>
                <span className="font-mono font-bold text-rose-800">{ageing['30+'] ?? 0}</span>
              </div>
            </div>
          </div>

          {/* Bills Register: Exports & Partial Payments */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Bills Register — Exports &amp; Partial Payments
              </h3>
              <span className="text-[11px] text-slate-500">{recentBills.length} bills</span>
            </div>

            {recentBills.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No bills recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="bg-slate-50/70 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Bill</th>
                      <th className="py-2.5 px-3">Project</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Net Payable</th>
                      <th className="py-2.5 px-3 text-right">Paid</th>
                      <th className="py-2.5 px-4 text-right">Exports &amp; Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentBills.map((bill) => {
                      const canPay = canManagePayments && [
                        'APPROVED',
                        'PARTIALLY_PAID',
                        'READY_FOR_SUBMISSION',
                        'SUBMITTED_TO_DEPARTMENT',
                        'PAYMENT_PENDING',
                      ].includes(bill.status);
                      return (
                        <tr key={bill.billId} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4">
                            <div className="flex items-center space-x-2">
                              <span className="font-mono font-bold text-slate-900">{bill.billNumber}</span>
                              <Badge variant="info">Rev {bill.revisionNumber ?? 0}</Badge>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700">{bill.projectName}</td>
                          <td className="py-3 px-3">
                            <Badge
                              variant={
                                bill.status === 'PAID' || bill.status === 'APPROVED'
                                  ? 'success'
                                  : bill.status === 'RETURNED' || bill.status === 'PARTIALLY_PAID'
                                  ? 'warning'
                                  : bill.status === 'REJECTED'
                                  ? 'danger'
                                  : 'default'
                              }
                            >
                              {bill.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                            ₹{Number(bill.netPayableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                            ₹{Number(bill.paidAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end space-x-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleExportPdf(bill)}
                                className="h-7 px-2 text-[11px]"
                                title="Export Abstract PDF"
                              >
                                <FileDown className="h-3.5 w-3.5 mr-1 text-rose-600" />
                                PDF
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleExportExcel(bill)}
                                className="h-7 px-2 text-[11px]"
                                title="Export Excel Sheet"
                              >
                                <FileSpreadsheet className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                Excel
                              </Button>
                              {isAuthenticated && onOpenPayments && (
                                <Button size="sm" variant="outline" onClick={() => onOpenPayments(bill.billId)} className="h-7 px-2 text-[11px]" title="View payment history and manage payments">
                                  {canPay ? 'Payments / Pay' : 'Payment history'}
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}


    </div>
  );
};
