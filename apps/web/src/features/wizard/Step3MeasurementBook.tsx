import React, { useState } from 'react';
import { WizardDraft } from '../../lib/idb';
import { Trash2, PlusCircle, MinusCircle, AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api-client';

interface Step3Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

export const Step3MeasurementBook: React.FC<Step3Props> = ({ draft, onChange }) => {
  const [activeItemIndex, setActiveItemIndex] = useState(0);
  const [conflictError, setConflictError] = useState<string | null>(null);

  if (draft.selectedItems.length === 0) {
    return (
      <div className="text-center py-12 bg-white rounded-xl border border-dashed border-slate-300 p-6">
        <AlertCircle className="h-8 w-8 text-slate-400 mx-auto mb-2" />
        <h4 className="text-sm font-semibold text-slate-800">No BOQ items selected</h4>
        <p className="text-xs text-slate-500 mt-1">
          Please return to Step 2 and select at least one BOQ item to record measurements.
        </p>
      </div>
    );
  }

  const currentItem = draft.selectedItems[activeItemIndex] || draft.selectedItems[0];

  const updateItemPartRate = (partRate: number) => {
    const updated = [...draft.selectedItems];
    updated[activeItemIndex] = {
      ...currentItem,
      partRatePct: partRate,
    };
    onChange({ selectedItems: updated });
  };

  const addMeasurementRow = async (sign: number = 1) => {
    const newMeas = {
      id: `meas-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sign,
      description: sign === 1 ? 'Main Structure' : 'Opening / Void Deduction',
      chainageOrLocation: 'CH 0+000',
      numberUnits: 1,
      length: 10,
      width: 2,
      heightOrDepth: 1,
      calculatedQty: sign * 20,
      formulaTemplate: 'L*W*H',
      rowVersion: 1,
    };

    try {
      const saved = await api.postMeasurement(currentItem.boqItemId, newMeas);
      const serverMeas = { ...newMeas, id: saved.id, rowVersion: saved.rowVersion };
      const updated = [...draft.selectedItems];
      updated[activeItemIndex] = {
        ...currentItem,
        measurements: [...currentItem.measurements, serverMeas],
      };
      onChange({ selectedItems: updated });
    } catch (e: any) {
      console.error('Failed to add measurement', e);
      const updated = [...draft.selectedItems];
      updated[activeItemIndex] = {
        ...currentItem,
        measurements: [...currentItem.measurements, newMeas],
      };
      onChange({ selectedItems: updated });
    }
  };

  const updateMeasurementRow = async (measId: string, updates: any) => {
    const merged = { ...currentItem.measurements.find((m) => m.id === measId), ...updates };
    const num = merged.numberUnits ?? 1;
    const l = merged.length ?? 1;
    const w = merged.width ?? 1;
    const h = merged.heightOrDepth ?? 1;
    const rawQty = num * l * w * h;
    merged.calculatedQty = Number((merged.sign * rawQty).toFixed(4));

    try {
      const saved = await api.patchMeasurement(currentItem.boqItemId, measId, merged);
      merged.rowVersion = saved.rowVersion;
    } catch (e: any) {
      if (e.message && e.message.includes('409')) {
        setConflictError('Conflict detected (409). Please reload measurements.');
        return;
      }
      console.error('Failed to update measurement', e);
    }

    const updated = [...draft.selectedItems];
    updated[activeItemIndex] = {
      ...currentItem,
      measurements: currentItem.measurements.map((m) => (m.id === measId ? merged : m)),
    };
    onChange({ selectedItems: updated });
  };

  const deleteMeasurementRow = (measId: string) => {
    const updated = [...draft.selectedItems];
    updated[activeItemIndex] = {
      ...currentItem,
      measurements: currentItem.measurements.filter((m) => m.id !== measId),
    };
    onChange({ selectedItems: updated });
  };

  const totalItemQty = currentItem.measurements.reduce((sum, m) => sum + m.calculatedQty, 0);
  const certifiedRate = currentItem.contractRate * (currentItem.partRatePct / 100);
  const totalItemAmount = totalItemQty * certifiedRate;

  return (
    <div className="space-y-4">
      {/* Item Tabs Header */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none">
        {draft.selectedItems.map((item, idx) => (
          <button
            key={item.boqItemId}
            onClick={() => setActiveItemIndex(idx)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              idx === activeItemIndex
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.itemNo} ({item.unit})
          </button>
        ))}
      </div>

      {/* Conflict alert */}
      {conflictError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-lg text-sm flex items-center space-x-2">
          <AlertCircle className="h-4 w-4" />
          <span>{conflictError}</span>
          <Button size="sm" variant="outline" onClick={() => setConflictError(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {/* Active Item Overview Card */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2 py-0.5 rounded">
                {currentItem.itemNo}
              </span>
              <h4 className="text-xs font-semibold text-slate-800">{currentItem.description}</h4>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Contract Rate: ₹{currentItem.contractRate.toLocaleString('en-IN')}/{currentItem.unit}
            </p>
          </div>

          {/* Part Rate Certification */}
          <div className="flex items-center space-x-2 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
            <span className="text-xs text-slate-600 font-medium">Part-Rate:</span>
            <input
              type="number"
              min="0"
              max="100"
              step="5"
              value={currentItem.partRatePct}
              onChange={(e) => updateItemPartRate(Number(e.target.value))}
              className="w-16 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs text-center font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <span className="text-xs font-bold text-slate-700">%</span>
            <span className="text-xs font-mono text-emerald-700 font-semibold ml-1">
              (₹{certifiedRate.toFixed(2)})
            </span>
          </div>
        </div>

        {/* MB Action Buttons */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => addMeasurementRow(1)}
              className="text-xs flex items-center space-x-1.5 text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100"
            >
              <PlusCircle className="h-3.5 w-3.5 text-emerald-600" />
              <span>Add Entry (+1)</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => addMeasurementRow(-1)}
              className="text-xs flex items-center space-x-1.5 text-rose-700 border-rose-200 bg-rose-50 hover:bg-rose-100"
            >
              <MinusCircle className="h-3.5 w-3.5 text-rose-600" />
              <span>Deduct Void (-1)</span>
            </Button>
          </div>
          <div className="text-xs text-slate-600">
            Certified Subtotal: <strong className="text-blue-700 font-bold text-sm">₹{totalItemAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
          </div>
        </div>

        {/* Measurement Rows Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2 px-2.5">Sign</th>
                <th className="py-2 px-2.5">Location / Chainage</th>
                <th className="py-2 px-2.5">No.</th>
                <th className="py-2 px-2.5">L (m)</th>
                <th className="py-2 px-2.5">W (m)</th>
                <th className="py-2 px-2.5">H (m)</th>
                <th className="py-2 px-2.5 text-right">Net Qty ({currentItem.unit})</th>
                <th className="py-2 px-2.5 text-center">Version</th>
                <th className="py-2 px-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {currentItem.measurements.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-6 text-slate-400">
                    No measurement lines entered. Click “Add Entry (+1)” or “Deduct Void (-1)” above.
                  </td>
                </tr>
              ) : (
                currentItem.measurements.map((m) => (
                  <tr key={m.id} className={m.sign === -1 ? 'bg-rose-50/40' : 'bg-white'}>
                    <td className="py-2 px-2.5">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold ${
                          m.sign === 1 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {m.sign === 1 ? '+1 Add' : '-1 Deduct'}
                      </span>
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="text"
                        value={m.chainageOrLocation || ''}
                        onChange={(e) => updateMeasurementRow(m.id, { chainageOrLocation: e.target.value })}
                        placeholder="e.g. CH 12+450"
                        className="w-28 text-xs border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="number"
                        value={m.numberUnits}
                        onChange={(e) => updateMeasurementRow(m.id, { numberUnits: Number(e.target.value) })}
                        className="w-12 text-xs border border-slate-200 rounded px-1 py-1 text-center"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="number"
                        value={m.length ?? ''}
                        onChange={(e) => updateMeasurementRow(m.id, { length: Number(e.target.value) })}
                        className="w-14 text-xs border border-slate-200 rounded px-1 py-1 text-center"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="number"
                        value={m.width ?? ''}
                        onChange={(e) => updateMeasurementRow(m.id, { width: Number(e.target.value) })}
                        className="w-14 text-xs border border-slate-200 rounded px-1 py-1 text-center"
                      />
                    </td>
                    <td className="py-2 px-2.5">
                      <input
                        type="number"
                        value={m.heightOrDepth ?? ''}
                        onChange={(e) => updateMeasurementRow(m.id, { heightOrDepth: Number(e.target.value) })}
                        className="w-14 text-xs border border-slate-200 rounded px-1 py-1 text-center"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono font-bold">
                      <span className={m.sign === -1 ? 'text-rose-700' : 'text-slate-800'}>
                        {m.calculatedQty.toFixed(4)}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-center">
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono">
                        v{m.rowVersion}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-center">
                      <button
                        onClick={() => deleteMeasurementRow(m.id)}
                        className="text-slate-400 hover:text-rose-600 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};