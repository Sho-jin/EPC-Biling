import React, { useRef, useState } from 'react';
import { WizardDraft } from '../../lib/idb';
import { compressSitePhoto, CompressedImageResult } from '../../lib/image-compression';
import { Camera, CheckCircle2, AlertCircle, RefreshCw, FileText } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';

interface Step4Props {
  draft: WizardDraft;
  onChange: (updates: Partial<WizardDraft>) => void;
}

const MANDATORY_CHECKLIST = [
  { type: 'MB_SHEET', label: 'Signed Measurement Book (MB) Printout', required: true },
  { type: 'SITE_PHOTOS', label: 'Geo-Tagged Site Execution Photographs', required: true },
  { type: 'TEST_REPORT', label: 'Quality Control & Cube Test Strength Report', required: true },
  { type: 'ROYALTY_CLEARANCE', label: 'Mining / Royalty Clearance Certificate', required: false },
  { type: 'LABOUR_CESS_DEC', label: 'BOCW Labour Cess Compliance Declaration', required: true },
];

export const Step4DocumentsEvidence: React.FC<Step4Props> = ({ draft, onChange }) => {
  const [compressing, setCompressing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeDocType, setActiveDocType] = useState('SITE_PHOTOS');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setCompressing(true);
    try {
      const newDocs = [...draft.documents];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const compressed: CompressedImageResult = await compressSitePhoto(file);

        newDocs.push({
          id: `doc-${Date.now()}-${i}`,
          documentType: activeDocType,
          fileName: compressed.file.name,
          fileSize: compressed.file.size,
          syncStatus: 'SYNCED', // Simulated upload sync
          fileBlob: compressed.file,
        });
      }

      onChange({ documents: newDocs });
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeDoc = (id: string) => {
    onChange({
      documents: draft.documents.filter((d) => d.id !== id),
    });
  };

  const retryUpload = (id: string) => {
    const updated = draft.documents.map((d) => {
      if (d.id === id) {
        return { ...d, syncStatus: 'SYNCED' as const };
      }
      return d;
    });
    onChange({ documents: updated });
  };

  return (
    <div className="space-y-6">
      {/* Upload Header & Client-Side Compression Note */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start space-x-3">
        <Camera className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-emerald-900">
            Step 4: Mandatory Document Checklist & Compressed Photos
          </h4>
          <p className="text-xs text-emerald-700 mt-0.5">
            Photos are compressed client-side to ≤1600px (~350 KB) to prevent mobile data overruns and OCI egress spikes.
          </p>
        </div>
      </div>

      {/* Mandatory Checklist Table */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <h4 className="text-xs font-semibold text-slate-800 mb-3">Project Document Checklist</h4>
        <div className="space-y-2">
          {MANDATORY_CHECKLIST.map((item) => {
            const attachedDocs = draft.documents.filter((d) => d.documentType === item.type);
            const isUploaded = attachedDocs.length > 0;

            return (
              <div
                key={item.type}
                className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50/50"
              >
                <div className="flex items-center space-x-2.5">
                  {isUploaded ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : item.required ? (
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                  ) : (
                    <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <div>
                    <span className="text-xs font-medium text-slate-800">{item.label}</span>
                    {item.required && (
                      <span className="ml-1.5 text-[10px] text-rose-600 font-semibold">*Mandatory</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <span className="text-[11px] text-slate-500">
                    {attachedDocs.length} attached
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActiveDocType(item.type);
                      fileInputRef.current?.click();
                    }}
                    className="text-xs h-7 px-2.5"
                  >
                    Upload
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf"
        onChange={handleFileUpload}
        className="hidden"
      />

      {compressing && (
        <div className="text-center py-4 text-xs text-blue-600 font-medium animate-pulse flex items-center justify-center space-x-2">
          <RefreshCw className="h-4 w-4 animate-spin" />
          <span>Compressing photos to ≤1600px (~350 KB)...</span>
        </div>
      )}

      {/* Uploaded Documents List with Sync Status Badges */}
      <div className="space-y-3">
        <h4 className="text-xs font-semibold text-slate-800">Uploaded Evidence Files</h4>
        {draft.documents.length === 0 ? (
          <div className="text-center py-8 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-xs text-slate-500">
            No files attached yet. Select an item from the checklist above to upload.
          </div>
        ) : (
          draft.documents.map((doc) => (
            <div
              key={doc.id}
              className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between shadow-sm"
            >
              <div className="flex items-center space-x-3">
                <FileText className="h-5 w-5 text-blue-600 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-800">{doc.fileName}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Category: {doc.documentType} • Size: {(doc.fileSize / 1024).toFixed(1)} KB
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                {/* Sync status badges per Blueprint Section 11.1 */}
                {doc.syncStatus === 'SYNCED' && <Badge variant="success">Synced</Badge>}
                {doc.syncStatus === 'SYNCING' && <Badge variant="info">Syncing...</Badge>}
                {doc.syncStatus === 'LOCAL_ONLY' && <Badge variant="warning">Local Only</Badge>}
                {doc.syncStatus === 'SYNC_FAILED' && (
                  <div className="flex items-center space-x-1">
                    <Badge variant="danger">Sync Failed</Badge>
                    <button
                      onClick={() => retryUpload(doc.id)}
                      className="text-xs text-blue-600 underline font-medium"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <button
                  onClick={() => removeDoc(doc.id)}
                  className="text-slate-400 hover:text-rose-600 text-xs ml-2"
                >
                  Remove
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
