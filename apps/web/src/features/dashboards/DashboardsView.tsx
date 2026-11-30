import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api-client';
import { Button } from '../../components/ui/button';
import { RefreshCw } from 'lucide-react';

interface DashboardMetrics {
  totalBills?: number;
  pendingApprovals?: number;
  overdueBills?: number;
  // other fields as needed
  [key: string]: any;
}

export const DashboardsView: React.FC = () => {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = async () => {
    setLoading(true);
    try {
      const data = await api.getDashboard();
      setMetrics(data);
      setError(null);
    } catch {
      setError('Failed to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  const refresh = () => {
    loadMetrics();
  };

  if (loading && !metrics) {
    return <p className="text-sm text-slate-600">Loading dashboard…</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">HQ Dashboard</h2>
        <Button size="sm" onClick={refresh} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {metrics && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Simple summary cards */}
          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-medium text-slate-600">Total Bills</h3>
            <p className="text-2xl font-bold text-slate-800 mt-1">
              {metrics.totalBills ?? '—'}
            </p>
          </div>
          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-medium text-slate-600">Pending Approvals</h3>
            <p className="text-2xl font-bold text-amber-700 mt-1">
              {metrics.pendingApprovals ?? '—'}
            </p>
          </div>
          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-medium text-slate-600">Overdue Bills</h3>
            <p className="text-2xl font-bold text-rose-600 mt-1">
              {metrics.overdueBills ?? '—'}
            </p>
          </div>
          {/* Additional cards can be added similarly */}
        </div>
      )}
    </div>
  );
};
