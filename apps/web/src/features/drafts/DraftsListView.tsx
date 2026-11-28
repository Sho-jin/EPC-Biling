import React, { useEffect, useState } from 'react';
import { WizardDraft, getAllDraftsFromIDB, deleteDraftFromIDB } from '../../lib/idb';
import { FileText, Clock, Trash2, ArrowRight } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';

interface DraftsListProps {
  onSelectDraft: (draft: WizardDraft) => void;
  onCreateNew: () => void;
}

export const DraftsListView: React.FC<DraftsListProps> = ({ onSelectDraft, onCreateNew }) => {
  const [drafts, setDrafts] = useState<WizardDraft[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDrafts = async () => {
    setLoading(true);
    try {
      const list = await getAllDraftsFromIDB();
      setDrafts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDrafts();
  }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteDraftFromIDB(id);
    await loadDrafts();
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Offline Field Bill Drafts</h2>
          <p className="text-xs text-slate-500">
            Locally autosaved IndexedDB drafts. Resilient to connectivity drops on site.
          </p>
        </div>
        <Button variant="primary" onClick={onCreateNew} className="text-xs">
          + Create New Draft
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs text-slate-400">Loading drafts...</div>
      ) : drafts.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-3">
          <FileText className="h-8 w-8 text-slate-400 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-800">No active local drafts</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            You do not have any unfinished bill drafts stored in browser IndexedDB.
          </p>
          <Button variant="outline" size="sm" onClick={onCreateNew}>
            Start New RA Bill
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {drafts.map((d) => {
            return (
              <div
                key={d.id}
                onClick={() => onSelectDraft(d)}
                className="bg-white p-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <Badge variant="info">{d.billType} Draft</Badge>
                    <span className="text-[11px] text-slate-400 flex items-center space-x-1">
                      <Clock className="h-3 w-3" />
                      <span>{new Date(d.updatedAt).toLocaleTimeString()}</span>
                    </span>
                  </div>

                  <h3 className="font-semibold text-sm text-slate-900 mt-2">
                    {d.projectId} — {d.contractId}
                  </h3>
                  <div className="text-xs text-slate-600 mt-1">
                    Period: {d.billingPeriodStart} to {d.billingPeriodEnd}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    <strong>{d.selectedItems.length}</strong> BOQ items • <strong>{d.documents.length}</strong> docs
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={(e) => handleDelete(d.id, e)}
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <span className="text-blue-600 font-semibold flex items-center">
                      Resume <ArrowRight className="h-3.5 w-3.5 ml-0.5" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
