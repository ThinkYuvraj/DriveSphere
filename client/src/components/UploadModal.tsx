import React, { useEffect, useRef, useState } from 'react';
import { FileText, FolderPlus, Sparkles, Upload, X } from 'lucide-react';
import { api, type AllocationRecommendation, type ConnectedAccount } from '../lib/api.ts';
import { formatBytes } from '../lib/format.ts';

interface UploadModalProps {
  open: boolean;
  initialTab: 'upload' | 'folder';
  accounts: ConnectedAccount[];
  activeParentDriveId?: string;
  activeParentAccountId?: number;
  onClose: () => void;
  onCompleted: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  open,
  initialTab,
  accounts,
  activeParentDriveId,
  activeParentAccountId,
  onClose,
  onCompleted,
}) => {
  const [tab, setTab] = useState<'upload' | 'folder'>(initialTab);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetAccountId, setTargetAccountId] = useState<number>(
    activeParentAccountId || accounts[0]?.id || 0
  );
  const [folderName, setFolderName] = useState('');
  const [recommendation, setRecommendation] = useState<AllocationRecommendation | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError(null);
    setSelectedFile(null);
    setFolderName('');
    setTargetAccountId(activeParentAccountId || accounts[0]?.id || 0);
  }, [open, initialTab, activeParentAccountId, accounts]);

  useEffect(() => {
    if (!open || tab !== 'upload') return;
    let cancelled = false;
    setLoadingRec(true);
    api
      .recommendDestination(selectedFile?.size ?? 0)
      .then((res) => {
        if (cancelled) return;
        setRecommendation(res.recommendation);
        if (!activeParentAccountId && res.recommendation.recommendedAccountId) {
          setTargetAccountId(res.recommendation.recommendedAccountId);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRec(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, selectedFile, activeParentAccountId]);

  if (!open) return null;

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !targetAccountId) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.uploadFile({
        file: selectedFile,
        accountId: targetAccountId,
        parentDriveId:
          activeParentAccountId === targetAccountId ? activeParentDriveId : undefined,
      });
      onCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim() || !targetAccountId) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createFolder({
        accountId: targetAccountId,
        name: folderName.trim(),
        parentDriveId:
          activeParentAccountId === targetAccountId ? activeParentDriveId : undefined,
      });
      onCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Folder creation failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 bg-[#F0F4F9] rounded-full">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors ${
                tab === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Smart Upload</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('folder')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors ${
                tab === 'folder' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>New Folder</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === 'upload' ? (
          <form onSubmit={handleUploadSubmit} className="p-4 sm:p-6 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700">
                  Select File
                </label>
                <span className="text-[11px] text-slate-400">Max 45 MB per upload</span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />

              {selectedFile ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/40 px-3.5 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {selectedFile.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {formatBytes(selectedFile.size, 2)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 rounded-md transition-colors"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                      aria-label="Clear selected file"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const dropped = e.dataTransfer.files?.[0];
                    if (dropped) setSelectedFile(dropped);
                  }}
                  className={`rounded-xl border-2 border-dashed px-4 py-5 text-center cursor-pointer transition-colors ${
                    dragOver
                      ? 'border-blue-500 bg-blue-50/60'
                      : 'border-slate-200 hover:border-blue-400 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="mx-auto h-9 w-9 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                    <Upload className="h-4 w-4" />
                  </div>
                  <div className="text-xs font-medium text-slate-800">
                    Click to choose a file or drag &amp; drop here
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Routed directly to your selected Google Drive
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700">
                  Target Google Account
                </label>
                {loadingRec && (
                  <span className="text-[11px] text-slate-400">Evaluating quotas...</span>
                )}
              </div>

              {recommendation && (
                <div className="mb-3 rounded-xl bg-blue-50/80 border border-blue-100 px-3.5 py-2.5 text-xs text-blue-900 flex items-start gap-2.5">
                  <Sparkles className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <span className="font-semibold">Smart Storage Allocation: </span>
                    <span className="text-blue-800">{recommendation.reason}</span>
                  </div>
                </div>
              )}

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1.5">
                {(recommendation?.candidates ?? []).map((cand) => {
                  const isRecommended = cand.accountId === recommendation?.recommendedAccountId;
                  const isSelected = targetAccountId === cand.accountId;
                  return (
                    <label
                      key={cand.accountId}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-all ${
                        !cand.eligible
                          ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'border-[#0B57D0] bg-blue-50/50 ring-1 ring-[#0B57D0]/20'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="radio"
                          name="targetAccount"
                          checked={isSelected}
                          disabled={!cand.eligible}
                          onChange={() => setTargetAccountId(cand.accountId)}
                          className="accent-[#0B57D0] shrink-0"
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cand.colorTag }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {cand.label || cand.email}
                            </span>
                            {isRecommended && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-blue-100 text-blue-700 shrink-0">
                                Recommended
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {cand.disqualificationReason || cand.email}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-num text-xs shrink-0">
                        <div className="text-slate-900 font-semibold">
                          {cand.availableBytes > 1e14
                            ? 'Unlimited'
                            : `${formatBytes(cand.availableBytes, 2)} free`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {cand.utilizationPercent}% used
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-full hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedFile || !targetAccountId || submitting}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full disabled:opacity-45 transition-colors"
              >
                {submitting ? 'Uploading to Drive...' : 'Upload File'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleFolderSubmit} className="p-4 sm:p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Folder Name
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Enter folder name"
                required
                className="w-full h-10 px-3.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#0B57D0]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Create Inside Account
              </label>
              <select
                value={targetAccountId}
                onChange={(e) => setTargetAccountId(Number(e.target.value))}
                className="w-full h-10 px-3.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-[#0B57D0]"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.label || acc.email} ({acc.email})
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-full hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!folderName.trim() || !targetAccountId || submitting}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full disabled:opacity-45 transition-colors"
              >
                {submitting ? 'Creating...' : 'Create Folder'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
