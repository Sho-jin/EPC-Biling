import React, { useState } from 'react';
import { api } from '../../lib/api-client';
import { Button } from '../../components/ui/button';
import { RefreshCw } from 'lucide-react';

// Simple revision diff UI – fetches revisions for a selected bill and displays field differences.
export const RevisionDiffView: React.FC = () => {
  const [billId, setBillId] = useState<string>('');
  const [revisions, setRevisions] = useState<any[]>([]);
  const [selectedRevIdx, setSelectedRevIdx] = useState<number>(-1);
  const [diff, setDiff] = useState<Record<string, { prev: any; next: any }> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRevisions = async (id: string) => {
    setLoading(true);
    try {
      const data = await api.get<any[]>(`/bills/${id}/revisions`);
      setRevisions(data);
      setError(null);
    } catch {
      setError('Failed to load revisions');
    } finally {
      setLoading(false);
    }
  };

  const computeDiff = (prev: any, next: any) => {
    const diffs: Record<string, { prev: any; next: any }> = {};
    const allKeys = new Set([...Object.keys(prev || {}), ...Object.keys(next || {})]);
    allKeys.forEach((k) => {
      if (prev?.[k] !== next?.[k]) {
        diffs[k] = { prev: prev?.[k], next: next?.[k] };
      }
    });
    setDiff(diffs);
  };

  const handleClone = async () => {
    if (!billId) return;
    try {
      await api.post<any>(`/bills/${billId}/clone`, {});
      alert('Bill cloned as a new revision');
    } catch {
      alert('Failed to clone bill');
    }
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold">Bill Revision Diffing</h3>
      <div className="flex items-center space-x-2">
        <input
          type="text"
          placeholder="Enter Bill ID..."
          value={billId}
          onChange={(e) => setBillId(e.target.value)}
          className="border border-slate-300 rounded px-2 py-1 text-sm"
        />
        <Button size="sm" onClick={() => loadRevisions(billId)} disabled={!billId || loading}>
          {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : 'Load Revisions'}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {revisions.length > 0 && (
        <div className="space-y-3">
          <select
            className="border border-slate-300 rounded px-2 py-1 text-sm"
            value={selectedRevIdx}
            onChange={(e) => {
              const idx = Number(e.target.value);
              setSelectedRevIdx(idx);
              if (idx > 0) computeDiff(revisions[idx - 1], revisions[idx]);
              else setDiff(null);
            }}
          >
            <option value={-1}>Select revision pair</option>
            {revisions.map((rev, i) => (
              <option key={rev.id || i} value={i}>
                Revision {i + 1}{rev.id ? ` (${rev.id})` : ''}
              </option>
            ))}
          </select>

          {diff && (
            <div className="border border-slate-200 rounded p-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2">Field</th>
                    <th className="p-2">Previous</th>
                    <th className="p-2">Current</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(diff).map(([field, { prev, next }]) => (
                    <tr key={field} className="border-t border-slate-100">
                      <td className="p-2 font-mono">{field}</td>
                      <td className="p-2">{String(prev)}</td>
                      <td className="p-2 font-bold text-blue-700">{String(next)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Button size="sm" variant="secondary" onClick={handleClone}>
            Clone Latest as Rev N+1
          </Button>
        </div>
      )}
    </div>
  );
};
