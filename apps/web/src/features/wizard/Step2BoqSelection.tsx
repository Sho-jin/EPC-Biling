import React, { useState, useEffect } from 'react';
import { WizardDraft } from '../../lib/idb';
import { Search, Check, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api-client';
import type { BoqItem } from '../../lib/api-client';

interface Step2Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

export const Step2BoqSelection: React.FC<Step2Props> = ({ draft, onChange }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const categoryFilter = 'ALL';

  const [boqItems, setBoqItems] = useState<BoqItem[]>([]);
  const [loadingBoq, setLoadingBoq] = useState(false);
  const [errorBoq, setErrorBoq] = useState<string | null>(null);

  // Load BOQ items when a contract is selected
  useEffect(() => {
    if (!draft.contractId) {
      setBoqItems([]);
      return;
    }
    setLoadingBoq(true);
    api
      .getBoq(draft.contractId)
      .then((data) => {
        setBoqItems(data);
        setErrorBoq(null);
      })
      .catch(() => {
        setErrorBoq('Failed to load BOQ items');
        setBoqItems([]);
      })
      .finally(() => setLoadingBoq(false));
  }, [draft.contractId]);

  const selectedItemIds = new Set(draft.selectedItems.map((i) => i.boqItemId));

  const filteredItems = boqItems.filter((item) => {
    const matchesSearch =
      item.itemNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'ALL' || (item as any).category === categoryFilter;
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">Select Contract BOQ Items for RA Certification</h4>
          <p className="text-xs text-slate-500">
            Selected items ({draft.selectedItems.length}) will have Measurement Book sheets generated in Step 3.
          </p>
        </div>
        {/* Search Input */}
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

      {/* Loading / error states */}
      {loadingBoq && <p className="text-sm text-slate-600">Loading BOQ items…</p>}
      {errorBoq && <p className="text-sm text-red-600">⚠ {errorBoq}</p>}

      {/* BOQ Items List */}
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
              onClick={() => toggleItem(item)}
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
                      <span className="text-xs text-slate-500">{(item as any).category}</span>
                    </div>
                    <p className="text-xs text-slate-700 mt-1 font-medium leading-relaxed">{item.description}</p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-sm font-bold text-slate-800">
                    ₹{item.contractRate.toLocaleString('en-IN')}/{item.unit}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Contract Qty: {item.contractQty.toLocaleString('en-IN')} {item.unit}
                  </div>
                </div>
              </div>

              {/* Cumulative Tracking Stats */}
              <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
                <div className="flex items-center space-x-4">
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
                    <span>Contract Overrun (+{(cumulativeQty - item.contractQty).toFixed(2)} {item.unit})</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
