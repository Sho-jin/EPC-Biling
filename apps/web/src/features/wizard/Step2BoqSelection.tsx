import React, { useState } from 'react';
import { WizardDraft } from '../../lib/idb';
import { Search, Check, AlertTriangle } from 'lucide-react';

interface Step2Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

// Mock active BOQ items for the contract
const CONTRACT_BOQ_CATALOG = [
  {
    boqItemId: 'boq-item-1',
    itemNo: 'BOQ-01',
    description: 'Earthwork excavation in foundation trenches in all kinds of soil including dressing and disposal up to 50m lead.',
    unit: 'cum',
    contractRate: 250.0,
    contractQty: 2500.0,
    previousCumulativeQty: 0.0,
    category: 'Civil Works',
  },
  {
    boqItemId: 'boq-item-2',
    itemNo: 'BOQ-02',
    description: 'Plain Cement Concrete (PCC) 1:4:8 nominal mix using 40mm graded stone aggregate under foundations and floors.',
    unit: 'cum',
    contractRate: 4500.0,
    contractQty: 400.0,
    previousCumulativeQty: 100.0,
    category: 'Civil Works',
  },
  {
    boqItemId: 'boq-item-3',
    itemNo: 'BOQ-03',
    description: 'Reinforced Cement Concrete (RCC) M-25 grade in columns, beams, suspended floors, roofs and staircases.',
    unit: 'cum',
    contractRate: 6800.0,
    contractQty: 1200.0,
    previousCumulativeQty: 350.0,
    category: 'Structural RCC',
  },
  {
    boqItemId: 'boq-item-4',
    itemNo: 'BOQ-04',
    description: 'High yield strength deformed (TMT) steel reinforcement bars Fe-500D grade for RCC works including cutting and bending.',
    unit: 'tonne',
    contractRate: 72000.0,
    contractQty: 95.0,
    previousCumulativeQty: 28.0,
    category: 'Steel Reinforcement',
  },
  {
    boqItemId: 'boq-item-5',
    itemNo: 'BOQ-05',
    description: 'Brick masonry with common burnt clay building bricks of class designation 7.5 in foundation and plinth in cement mortar 1:6.',
    unit: 'cum',
    contractRate: 5200.0,
    contractQty: 600.0,
    previousCumulativeQty: 150.0,
    category: 'Masonry Works',
  },
];

export const Step2BoqSelection: React.FC<Step2Props> = ({ draft, onChange }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const categoryFilter = 'ALL';

  const selectedItemIds = new Set(draft.selectedItems.map((i) => i.boqItemId));

  const filteredItems = CONTRACT_BOQ_CATALOG.filter((item) => {
    const matchesSearch =
      item.itemNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'ALL' || item.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const toggleItem = (item: (typeof CONTRACT_BOQ_CATALOG)[0]) => {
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
            partRatePct: 100.0,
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
          />
        </div>
      </div>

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
                isSelected
                  ? 'bg-blue-50/70 border-blue-400 shadow-sm'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start space-x-3">
                  <div
                    className={`h-6 w-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 border ${
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-300 text-transparent'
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
                    <p className="text-xs text-slate-700 mt-1 font-medium leading-relaxed">
                      {item.description}
                    </p>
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
