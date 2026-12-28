import React, { useEffect, useState } from 'react';
import { api, isUuid } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { RefreshCw, Layers, GitBranch } from 'lucide-react';

export const RevisionDiffView: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const [billOptions, setBillOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [billId, setBillId] = useState<string>('');
  const [revisions, setRevisions] = useState<any[]>([]);
  const [selectedRevIdx, setSelectedRevIdx] = useState<number>(-1);
  const [diffRows, setDiffRows] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated) {
      setBillOptions([]);
      setBillId('');
      setError('Sign in to load bills and revisions.');
      return () => { cancelled = true; };
    }

    setError(null);
    api.getBills()
      .then((rows) => {
        if (cancelled) return;
        const opts = (Array.isArray(rows) ? rows : [])
          .filter((row: any) => isUuid(row.id))
          .map((row: any) => ({
            id: row.id,
            label: `${row.bill_number || 'Bill'} — ${row.project_name || 'Project'} (Rev ${row.revision_number ?? 0})`,
          }));
        setBillOptions(opts);
        setBillId((current) => opts.some((option) => option.id === current) ? current : (opts[0]?.id || ''));
        if (opts.length === 0) setError('No bills are available for your account yet.');
      })
      .catch((err: any) => {
        if (!cancelled) {
          setBillOptions([]);
          setBillId('');
          setError(err?.message || 'Could not load bills from the server.');
        }
      });
    return () => { cancelled = true; };
  }, [isAuthenticated]);

  const loadRevisions = async (id: string) => {
    if (!id) return;
    if (!isAuthenticated || !isUuid(id)) {
      setError('Enter a valid server bill ID and sign in to load revisions.');
      setRevisions([]);
      setDiffRows(null);
      return;
    }
    setLoading(true);
    setError(null);
    setStatusMessage(null);
    try {
      const data = await api.getBillRevisions(id);
      setRevisions(data);
      setSelectedRevIdx(data.length >= 2 ? data.length - 1 : (data.length === 1 ? 0 : -1));
      if (data.length >= 2) {
        const diff = await api.getRevisionDiff(data[data.length - 2].id, data[data.length - 1].id);
        setDiffRows(diff);
      } else {
        setDiffRows(null);
      }
      if (data.length === 0) setError('No revisions were returned for this bill.');
    } catch (err: any) {
      setRevisions([]);
      setDiffRows(null);
      setSelectedRevIdx(-1);
      setError(err?.message || 'Could not fetch revisions for this bill.');
    } finally {
      setLoading(false);
    }
  };

  const handleClone = async () => {
    if (!billId) return;
    if (!isAuthenticated || !isUuid(billId)) {
      setError('A valid authenticated server bill is required to clone a revision.');
      return;
    }
    setError(null);
    setStatusMessage(null);
    try {
      const res = await api.cloneBillRevision(billId, 'Cloned from Revision Diff view');
      setStatusMessage(`Cloned into editable Revision ${res.newRevision?.revision_number ?? 'N+1'}.`);
      await loadRevisions(billId);
    } catch (err: any) {
      setError(err?.message || 'Failed to clone bill revision.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
          <Layers className="h-5 w-5 text-blue-600" />
          <span>Bill Revision Diff &amp; Cloning (Rev N → N+1)</span>
        </h2>
        <p className="text-xs text-slate-500">
          Compare immutable revision snapshots item-by-item and clone editable Revision N+1 drafts.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <select
          aria-label="Select Bill"
          value={billId}
          onChange={(e) => setBillId(e.target.value)}
          className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white"
        >
          {billOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="Or enter Bill UUID..."
          value={billId}
          onChange={(e) => setBillId(e.target.value)}
          className="sm:w-56 border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono"
        />
        <Button size="sm" variant="primary" onClick={() => loadRevisions(billId)} disabled={!billId || loading}>
          {loading ? <RefreshCw className="h-4 w-4 animate-spin mr-1" /> : null}
          Load Revisions
        </Button>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 rounded-lg text-xs">
          {error}
        </div>
      )}
      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-lg text-xs">
          {statusMessage}
        </div>
      )}

      {revisions.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <label className="text-xs font-semibold text-slate-700">Revision:</label>
              <select
                className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                value={selectedRevIdx}
                onChange={async (e) => {
                  const idx = Number(e.target.value);
                  setSelectedRevIdx(idx);
                  if (idx > 0 && isUuid(billId)) {
                    try {
                      const rows = await api.getRevisionDiff(revisions[idx - 1].id, revisions[idx].id);
                      setDiffRows(rows);
                    } catch (err: any) {
                      setError(err?.message || 'Could not load the selected revision comparison.');
                    }
                  }
                }}
              >
                {revisions.map((rev, i) => (
                  <option key={rev.id || i} value={i}>
                    Revision {rev.revision_number ?? i} ({rev.status})
                  </option>
                ))}
              </select>
            </div>

            <Button size="sm" variant="secondary" onClick={handleClone}>
              <GitBranch className="h-3.5 w-3.5 mr-1.5" />
              Clone Latest as Rev N+1
            </Button>
          </div>

          {!diffRows ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600">
              Only 1 revision (Rev 0) exists for this bill. Click{' '}
              <strong>Clone Latest as Rev N+1</strong> to create a subsequent revision.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2.5">Item</th>
                    <th className="p-2.5">Description</th>
                    <th className="p-2.5 text-center">Part Rate %</th>
                    <th className="p-2.5 text-right">Qty (Old → New)</th>
                    <th className="p-2.5 text-right">Amount (Old → New)</th>
                    <th className="p-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {diffRows.map((row, idx) => (
                    <tr key={row.boqItemId || idx} className={row.hasChanges ? 'bg-amber-50/40' : ''}>
                      <td className="p-2.5 font-mono font-bold">{row.itemNo}</td>
                      <td className="p-2.5">{row.description}</td>
                      <td className="p-2.5 text-center font-mono">
                        {row.oldPartRatePct}% → {row.newPartRatePct}%
                      </td>
                      <td className="p-2.5 text-right font-mono whitespace-nowrap">
                        {row.oldQty} → <strong>{row.newQty}</strong>
                      </td>
                      <td className="p-2.5 text-right font-mono whitespace-nowrap">
                        ₹{Number(row.oldAmount).toLocaleString('en-IN')} →{' '}
                        <strong className="text-blue-700">
                          ₹{Number(row.newAmount).toLocaleString('en-IN')}
                        </strong>
                      </td>
                      <td className="p-2.5 text-center">
                        <Badge variant={row.hasChanges ? 'warning' : 'default'}>
                          {row.hasChanges ? 'Modified' : 'Unchanged'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
