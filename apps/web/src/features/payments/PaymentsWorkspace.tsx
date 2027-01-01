import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '@epc-billflow/shared';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { RefreshCw, RotateCcw } from 'lucide-react';

type Bill = { id?: string; billId?: string; bill_number?: string; billNumber?: string; project_name?: string; projectName?: string; status?: string; calculation_snapshot?: any; netPayableAmount?: number | string };
type Payment = { id: string; amount: number | string; reversedAmount?: number | string; netAmount?: number | string; paymentMode?: string; referenceNo?: string; paymentDate?: string; remarks?: string; recordedAt?: string };
type Summary = { billId: string; billNumber?: string; status?: string; netPayableAmount?: number | string; totalPaidAmount?: number | string; balanceRemaining?: number | string; payments?: Payment[] };
const idOf = (b: Bill) => String(b.id || b.billId || '');
const numberOf = (b: Bill) => b.bill_number || b.billNumber || idOf(b);
const money = (v: unknown) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const paymentRoles = [UserRole.ACCOUNTS_EXECUTIVE, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN, UserRole.MANAGEMENT];

export const PaymentsWorkspace: React.FC<{ initialBillId?: string | null }> = ({ initialBillId }) => {
  const { user } = useAuth();
  const canManage = paymentRoles.includes(user?.role as UserRole);
  const [bills, setBills] = useState<Bill[]>([]);
  const [billId, setBillId] = useState(initialBillId || '');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('NEFT/RTGS');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [reversal, setReversal] = useState<Payment | null>(null);
  const [reversalAmount, setReversalAmount] = useState('');
  const [reason, setReason] = useState('');
  const [paymentAttempt, setPaymentAttempt] = useState<{ fingerprint: string; key: string } | null>(null);
  const [reversalAttempt, setReversalAttempt] = useState<{ fingerprint: string; key: string } | null>(null);

  const loadBills = useCallback(async () => {
    try {
      const rows = await api.getBills();
      const live = (Array.isArray(rows) ? rows : []).filter((b: Bill) => idOf(b) && !idOf(b).startsWith('bill-'));
      setBills(live);
      setBillId((current) => initialBillId && live.some((b) => idOf(b) === initialBillId) ? initialBillId : live.some((b) => idOf(b) === current) ? current : idOf(live[0] || {}));
    } catch (e: any) { setError(e?.message || 'Unable to load bills.'); }
  }, [initialBillId]);
  const loadPayments = useCallback(async () => {
    if (!billId) { setSummary(null); return; }
    try { setSummary(await api.getPayments(billId)); }
    catch (e: any) { setError(e?.message || 'Unable to load payment history.'); setSummary(null); }
  }, [billId]);
  useEffect(() => { void loadBills(); }, [loadBills]);
  useEffect(() => { void loadPayments(); }, [loadPayments]);
  const selected = useMemo(() => bills.find((b) => idOf(b) === billId), [bills, billId]);
  const payable = Number(summary?.netPayableAmount ?? selected?.calculation_snapshot?.netPayableAmount ?? selected?.netPayableAmount ?? 0);
  const paid = Number(summary?.totalPaidAmount || 0);
  const balance = Number(summary?.balanceRemaining ?? Math.max(0, payable - paid));

  const record = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !billId || !amount || Number(amount) <= 0 || Number(amount) > balance || !reference.trim()) return;
    const payload = { amount: Number(amount), paymentMode: mode, referenceNo: reference.trim(), paymentDate: date, remarks: remarks.trim() };
    const fingerprint = JSON.stringify({ billId, ...payload });
    const key = paymentAttempt?.fingerprint === fingerprint ? paymentAttempt.key : crypto.randomUUID();
    setPaymentAttempt({ fingerprint, key }); setBusy(true); setError('');
    try { await api.recordPayment(billId, payload, key); setAmount(''); setReference(''); setRemarks(''); setPaymentAttempt(null); await loadPayments(); await loadBills(); }
    catch (err: any) { setError(err?.message || 'Payment failed. Retry with unchanged details to reuse the same request key.'); }
    finally { setBusy(false); }
  };
  const reverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !reversal || !reason.trim() || Number(reversalAmount) <= 0) return;
    const payload = { amount: Number(reversalAmount), reason: reason.trim() };
    const fingerprint = JSON.stringify({ billId, paymentId: reversal.id, ...payload });
    const key = reversalAttempt?.fingerprint === fingerprint ? reversalAttempt.key : crypto.randomUUID();
    setReversalAttempt({ fingerprint, key }); setBusy(true); setError('');
    try { await api.reversePayment(billId, reversal.id, payload, key); setReversal(null); setReason(''); setReversalAmount(''); setReversalAttempt(null); await loadPayments(); await loadBills(); }
    catch (err: any) { setError(err?.message || 'Reversal failed. Retry with unchanged details.'); }
    finally { setBusy(false); }
  };

  return <main className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-slate-900">Payments</h1><p className="text-sm text-slate-500">Live payment ledger, outstanding balances and reversals.</p></div><Button size="sm" variant="outline" disabled={busy} onClick={() => { void loadBills(); void loadPayments(); }}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button></header>
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    <section className="rounded-xl border bg-white p-4"><label htmlFor="payment-bill" className="mb-2 block text-xs font-semibold text-slate-500">SELECT BILL</label><select id="payment-bill" value={billId} onChange={(e) => { setBillId(e.target.value); setReversal(null); }} className="w-full max-w-2xl rounded-lg border px-3 py-2 text-sm"><option value="">Choose a bill</option>{bills.map((b) => <option key={idOf(b)} value={idOf(b)}>{numberOf(b)} — {b.project_name || b.projectName || 'Project'} ({b.status || 'Unknown'})</option>)}</select>{!bills.length && <p className="mt-2 text-sm text-slate-500">No live bills are available for your account.</p>}</section>
    {billId && <>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[{ label: 'Bill', value: summary?.billNumber || (selected ? numberOf(selected) : billId) }, { label: 'Net payable', value: money(payable) }, { label: 'Total received', value: money(paid) }, { label: 'Outstanding', value: money(balance) }].map((x) => <div key={x.label} className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">{x.label}</p><p className="mt-2 text-lg font-bold text-slate-900">{x.value}</p></div>)}</section>
      <section className="overflow-hidden rounded-xl border bg-white"><div className="flex items-center justify-between border-b p-4"><h2 className="font-semibold">Payment history</h2>{summary?.status && <Badge variant={summary.status === 'PAID' ? 'success' : 'info'}>{summary.status}</Badge>}</div>{!summary?.payments?.length ? <p className="p-5 text-sm text-slate-500">No payments recorded for this bill.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{['Date','Reference / mode','Recorded','Reversed','Net','Action'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody className="divide-y">{summary.payments.map((p) => { const net = Number(p.netAmount ?? Number(p.amount) - Number(p.reversedAmount || 0)); return <tr key={p.id}><td className="px-4 py-3">{String(p.paymentDate || p.recordedAt || '').slice(0,10) || '—'}</td><td className="px-4 py-3"><div className="font-medium">{p.referenceNo || '—'}</div><div className="text-xs text-slate-500">{p.paymentMode || '—'} {p.remarks ? `· ${p.remarks}` : ''}</div></td><td className="px-4 py-3 text-right">{money(p.amount)}</td><td className="px-4 py-3 text-right">{money(p.reversedAmount)}</td><td className="px-4 py-3 text-right font-semibold">{money(net)}</td><td className="px-4 py-3">{canManage && net > 0 && <Button size="sm" variant="outline" onClick={() => { setReversal(p); setReversalAmount(net.toFixed(2)); setReason(''); }}><RotateCcw className="mr-1 h-3 w-3"/>Reverse</Button>}</td></tr>; })}</tbody></table></div>}</section>
      {canManage && <section className="rounded-xl border bg-white p-4"><h2 className="mb-3 font-semibold">Record payment</h2>{balance <= 0 ? <p className="text-sm text-slate-500">No outstanding balance remains.</p> : <form onSubmit={record} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label className="text-xs text-slate-600">Amount (₹)<input required type="number" min="0.01" max={balance} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"/></label><label className="text-xs text-slate-600">Payment mode<select value={mode} onChange={(e) => setMode(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"><option>NEFT/RTGS</option><option>RTGS</option><option>NEFT</option><option>IMPS</option><option>Cheque</option><option>Other</option></select></label><label className="text-xs text-slate-600">Reference number<input required value={reference} onChange={(e) => setReference(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"/></label><label className="text-xs text-slate-600">Payment date<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"/></label><label className="text-xs text-slate-600 sm:col-span-2">Remarks<input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"/></label><div className="flex items-end"><Button type="submit" disabled={busy || !amount || !reference.trim() || Number(amount) > balance}>{busy ? 'Saving…' : 'Record payment'}</Button></div></form>}</section>}
    </>}
    {reversal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"><form onSubmit={reverse} className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl"><h2 className="font-semibold">Reverse payment</h2><p className="text-xs text-slate-500">Unreversed amount: {money(reversal.netAmount ?? Number(reversal.amount) - Number(reversal.reversedAmount || 0))}</p><label className="block text-xs text-slate-600">Amount<input required type="number" min="0.01" max={Number(reversal.netAmount ?? Number(reversal.amount) - Number(reversal.reversedAmount || 0))} step="0.01" value={reversalAmount} onChange={(e) => setReversalAmount(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"/></label><label className="block text-xs text-slate-600">Reason<input required value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded border p-2 text-sm"/></label><div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setReversal(null)}>Cancel</Button><Button type="submit" disabled={busy || !reason.trim()}>{busy ? 'Processing…' : 'Confirm reversal'}</Button></div></form></div>}
  </main>;
};
