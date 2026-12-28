import React, { useState, useEffect } from 'react';
import { WizardDraft } from '../../lib/idb';
import { Search, Check, AlertTriangle, AlertCircle, RefreshCw } from 'lucide-react';
import { api, isUuid } from '../../lib/api-client';
import type { BoqItem } from '../../lib/api-client';
import { useAuth } from '../../context/AuthContext';
import { DEMO_BOQ_ITEMS } from '../../lib/demo-data';

interface Step2Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

export const Step2BoqSelection: React.FC<Step2Props> = ({ draft, onChange }) => {
  const { isAuthenticated, isDemoMode } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [boqItems, setBoqItems] = useState<BoqItem[]>([]);
  const [loadingBoq, setLoadingBoq] = useState(false);
  const [boqError, setBoqError] = useState<string | null>(null);
  const [boqAttempt, setBoqAttempt] = useState(0);

  // Load BOQ items for the selected contract. Never substitute demo BOQ in authenticated mode.
  useEffect(() => {
    let active = true;

    if (!draft.contractId) {
      setBoqItems([]);
      setBoqError(null);
      setLoadingBoq(false);
      return () => { active = false; };
    }

    if (isDemoMode && !isAuthenticated) {
      setBoqItems(DEMO_BOQ_ITEMS);
      setBoqError(null);
      setLoadingBoq(false);
      return () => { active = false; };
    }

    if (!isAuthenticated) {
      setBoqItems([]);
      setBoqError('Please sign in to load contract BOQ items.');
      setLoadingBoq(false);
      return () => { active = false; };
    }

    if (!isUuid(draft.projectId) || !isUuid(draft.contractId)) {
      setBoqItems([]);
      setBoqError('The selected project or contract has an invalid identifier. Please return to Step 1.');
      setLoadingBoq(false);
      return () => { active = false; };
    }

    setBoqItems([]);
    setBoqError(null);
    setLoadingBoq(true);

    api.getBoq(draft.projectId, draft.contractId)
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setBoqItems(list);
        const validIds = new Set(list.map((item) => item.boqItemId));
        const retained = draft.selectedItems.filter((item) => validIds.has(item.boqItemId));
        if (retained.length !== draft.selectedItems.length) {
          onChange({ selectedItems: retained });
        }
      })
      .catch((error: any) => {
        if (!active) return;
        setBoqItems([]);
        setBoqError(error?.message || 'Unable to load BOQ items. Please retry.');
      })
      .finally(() => {
        if (active) setLoadingBoq(false);
      });

    return () => { active = false; };
  }, [draft.projectId, draft.contractId, isAuthenticated, isDemoMode, boqAttempt]);

  const selectedItemIds = new Set(draft.selectedItems.map((i) => i.boqItemId));
  const categories = ['ALL', ...Array.from(new Set(boqItems.map((b) => b.category || 'BOQ')))];

  const filteredItems = boqItems.filter((item) => {
    const matchesSearch =
      item.itemNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'ALL' || item.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const toggleItem = (item: BoqItem) => {
    if (selectedItemIds.has(item.boqItemId)) {
      onChange({
        selectedItems: draft.selectedItems.filter((i) => i.boqItemId !== item.boqItemId),
      });
    } else {
      onChange({
        selectedItems: [
          ...draft.selectedItems,
          {
            boqItemId: item.boqItemId,
            itemNo: item.itemNo,
            description: item.description,
            unit: item.unit,
            contractRate: item.contractRate,
            partRatePct: 100,
            previousCumulativeQty: item.previousCumulativeQty,
            measurements: [],
          },
        ],
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">Select Contract BOQ Items for RA Certification</h4>
          <p className="text-xs text-slate-500">
            Selected items ({draft.selectedItems.length}) will have Measurement Book sheets generated in Step 3.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
          <select
            aria-label="Filter by BOQ category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="text-xs px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'All Categories' : c}
              </option>
            ))}
          </select>
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by code or description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-xs pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={loadingBoq}
            />
          </div>
        </div>
      </div>

      {loadingBoq && <p role="status" className="text-sm text-slate-600">Loading BOQ items…</p>}
      {boqError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{boqError}</span>
          {isAuthenticated && <button type="button" onClick={() => setBoqAttempt((n) => n + 1)} className="inline-flex items-center gap-1 font-semibold underline"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>}
        </div>
      )}

      {!loadingBoq && !boqError && filteredItems.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-500">
          {boqItems.length === 0 ? 'No BOQ items are available for this contract.' : 'No BOQ items match your filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isSelected = selectedItemIds.has(item.boqItemId);
            const currentBillItem = draft.selectedItems.find((i) => i.boqItemId === item.boqItemId);
            const currentQty = currentBillItem
              ? currentBillItem.measurements.reduce((sum, m) => sum + m.calculatedQty, 0)
              : 0;
            const cumulativeQty = item.previousCumulativeQty + currentQty;
            const isExcess = cumulativeQty > item.contractQty;

            return (
              <div
                key={item.boqItemId}
                onClick={() => { if (!loadingBoq && !boqError) toggleItem(item); }}
                className={`p-4 rounded-xl border transition-all cursor-pointer ${
                  isSelected ? 'bg-blue-50/70 border-blue-400 shadow-sm' : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start space-x-3">
                    <div
                      className={`h-6 w-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 border ${
                        isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                          {item.itemNo}
                        </span>
                        <span className="text-xs text-slate-500">{item.category}</span>
                      </div>
                      <p className="text-xs text-slate-700 mt-1 font-medium leading-relaxed">{item.description}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-slate-800 whitespace-nowrap">
                      ₹{item.contractRate.toLocaleString('en-IN')}/{item.unit}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                      Contract Qty: {item.contractQty.toLocaleString('en-IN')} {item.unit}
                    </div>
                  </div>
                </div>

                {/* Cumulative Tracking Stats */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>
                      Prior Executed: <strong className="text-slate-800">{item.previousCumulativeQty}</strong> {item.unit}
                    </span>
                    {isSelected && (
                      <span>
                        Current Bill Qty: <strong className="text-blue-700">{currentQty.toFixed(2)}</strong> {item.unit}
                      </span>
                    )}
                    {isSelected && (
                      <span>
                        Cumulative: <strong className="text-slate-800">{cumulativeQty.toFixed(2)}</strong> {item.unit}
                      </span>
                    )}
                  </div>
                  {isExcess && (
                    <div className="flex items-center space-x-1 text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 text-[11px] font-medium">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      <span>
                        Contract Overrun (+{(cumulativeQty - item.contractQty).toFixed(2)} {item.unit})
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
