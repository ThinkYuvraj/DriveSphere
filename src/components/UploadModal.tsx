import React, { useEffect, useState } from 'react';
import { FolderPlus, Sparkles, Upload, X } from 'lucide-react';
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
      <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Smart Upload</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('folder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'folder' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>New Folder</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === 'upload' ? (
          <form onSubmit={handleUploadSubmit} className="p-6 space-y-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Select File (max 45 MB per upload)
              </label>
              <input
                type="file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 border border-slate-200 rounded-lg p-2"
              />
              {selectedFile && (
                <div className="mt-2 text-xs text-slate-500 font-mono-num">
                  {selectedFile.name} · {formatBytes(selectedFile.size)}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-slate-700">
                  Target Google Account
                </label>
                {loadingRec && (
                  <span className="text-[11px] text-slate-400">Evaluating quotas...</span>
                )}
              </div>

              {recommendation && (
                <div className="mb-3 rounded-lg bg-blue-50/70 border border-blue-100 p-3 text-xs text-blue-900 flex items-start gap-2">
                  <Sparkles className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Smart Storage Allocation</div>
                    <div className="text-blue-800 mt-0.5">{recommendation.reason}</div>
                  </div>
                </div>
              )}

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(recommendation?.candidates ?? []).map((cand) => {
                  const isRecommended = cand.accountId === recommendation?.recommendedAccountId;
                  const isSelected = targetAccountId === cand.accountId;
                  return (
                    <label
                      key={cand.accountId}
                      className={`flex items-center justify-between gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        !cand.eligible
                          ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'border-blue-500 bg-blue-50/40'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="radio"
                          name="targetAccount"
                          checked={isSelected}
                          disabled={!cand.eligible}
                          onChange={() => setTargetAccountId(cand.accountId)}
                          className="accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {cand.label || cand.email}
                            {isRecommended && (
                              <span className="ml-2 text-blue-600 font-medium">
                                · Recommended
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {cand.disqualificationReason || cand.email}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-num text-xs shrink-0">
                        <div className="text-slate-900 font-medium">
                          {cand.availableBytes > 1e14
                            ? 'Unlimited'
                            : `${formatBytes(cand.availableBytes)} free`}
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
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedFile || !targetAccountId || submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                {submitting ? 'Uploading to Drive...' : 'Upload File'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleFolderSubmit} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Folder Name
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="e.g. Q4 Financial Archives"
                required
                className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Create Inside Account
              </label>
              <select
                value={targetAccountId}
                onChange={(e) => setTargetAccountId(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-500"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.label || acc.email} ({acc.email})
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!folderName.trim() || !targetAccountId || submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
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
