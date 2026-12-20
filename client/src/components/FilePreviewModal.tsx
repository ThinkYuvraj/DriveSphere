import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderInput,
  Music,
  Pencil,
  RotateCcw,
  Share2,
  Shield,
  Trash2,
  UserPlus,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  api,
  apiUrl,
  type ConnectedAccount,
  type DriveFileItem,
  type DrivePermission,
} from '../lib/api.ts';
import { formatBytes, formatCategoryLabel, formatRelativeDate } from '../lib/format.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface FilePreviewModalProps {
  file: DriveFileItem | null;
  accounts: ConnectedAccount[];
  folders: DriveFileItem[];
  onClose: () => void;
  onUpdated: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  accounts,
  folders,
  onClose,
  onUpdated,
}) => {
  const [previewData, setPreviewData] = useState<{
    previewType: 'metadata' | 'text' | 'dataUrl' | 'media';
    mediaKind?: 'video' | 'audio' | 'image' | 'pdf';
    streamUrl?: string;
    textContent?: string;
    dataUrl?: string;
    mimeType?: string;
    extension?: string;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [mediaBlobUrl, setMediaBlobUrl] = useState<string | null>(null);
  const [mediaStreamError, setMediaStreamError] = useState(false);
  const [imageZoom, setImageZoom] = useState(1);
  const [textViewMode, setTextViewMode] = useState<'rendered' | 'source'>('rendered');
  const [copiedSource, setCopiedSource] = useState(false);

  const [permissions, setPermissions] = useState<DrivePermission[]>([]);
  const [loadingPerms, setLoadingPerms] = useState(false);

  const [renameValue, setRenameValue] = useState('');
  const [copyTargetAccountId, setCopyTargetAccountId] = useState<number>(0);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>('');

  const [shareType, setShareType] = useState<'user' | 'anyone'>('user');
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<'reader' | 'commenter' | 'writer'>('reader');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DrivePermission | null>(null);

  useEffect(() => {
    if (!file) return;
    setRenameValue(file.name);
    setCopyTargetAccountId(file.accountId);
    setMoveTargetFolderId('');
    setFeedback(null);
    setPreviewData(null);
    setMediaBlobUrl(null);
    setMediaStreamError(false);
    setImageZoom(1);
    setTextViewMode('rendered');
    setCopiedSource(false);

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setLoadingPreview(true);
    api
      .previewFile(file.id)
      .then(async (res) => {
        if (cancelled) return;
        setPreviewData(res);
        if (res.previewType === 'media' && !res.streamUrl) {
          try {
            const url = await api.fetchFileBlobUrl(file.id);
            if (cancelled) {
              URL.revokeObjectURL(url);
              return;
            }
            createdBlobUrl = url;
            setMediaBlobUrl(url);
          } catch (err) {
            if (!cancelled) {
              setFeedback({
                type: 'err',
                text: err instanceof Error ? err.message : 'Unable to stream media',
              });
            }
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFeedback({
            type: 'err',
            text: err instanceof Error ? err.message : 'Preview failed',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    setLoadingPerms(true);
    api
      .getPermissions(file.id)
      .then((res) => {
        if (!cancelled) setPermissions(res.permissions);
      })
      .catch(() => {
        if (!cancelled) setPermissions(file.permissionsSummary ?? []);
      })
      .finally(() => {
        if (!cancelled) setLoadingPerms(false);
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [file]);

  if (!file) return null;

  const sameAccountFolders = folders.filter(
    (f) => f.accountId === file.accountId && f.driveFileId !== file.driveFileId
  );

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameValue.trim() || renameValue.trim() === file.name) return;
    setBusyAction('rename');
    setFeedback(null);
    try {
      await api.updateFile(file.id, { name: renameValue.trim() });
      setFeedback({ type: 'ok', text: 'File renamed in Google Drive.' });
      onUpdated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Rename failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleMove = async () => {
    if (!moveTargetFolderId) return;
    setBusyAction('move');
    setFeedback(null);
    try {
      await api.updateFile(file.id, {
        addParentId: moveTargetFolderId,
        removeParentId: file.parentDriveId ?? undefined,
      });
      setFeedback({ type: 'ok', text: 'File moved to selected folder.' });
      onUpdated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Move failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopy = async () => {
    setBusyAction('copy');
    setFeedback(null);
    try {
      await api.copyFile(file.id, {
        targetAccountId: copyTargetAccountId,
        newName: `Copy of ${file.name}`,
      });
      setFeedback({
        type: 'ok',
        text:
          copyTargetAccountId === file.accountId
            ? 'Copied file within the same Google Drive.'
            : 'Copied file across connected Google Drive accounts.',
      });
      onUpdated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Copy failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddPermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shareType === 'user' && !shareEmail.trim()) return;
    setBusyAction('share');
    setFeedback(null);
    try {
      const res = await api.addPermission(file.id, {
        type: shareType,
        role: shareRole,
        emailAddress: shareType === 'user' ? shareEmail.trim() : undefined,
      });
      setPermissions(res.permissions);
      setShareEmail('');
      setFeedback({ type: 'ok', text: 'Sharing permission updated in Google Drive.' });
      onUpdated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Sharing failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangeRole = async (permId: string, role: 'reader' | 'commenter' | 'writer') => {
    setBusyAction(`perm-${permId}`);
    setFeedback(null);
    try {
      const res = await api.updatePermission(file.id, permId, role);
      setPermissions(res.permissions);
      setFeedback({ type: 'ok', text: 'Permission role updated.' });
      onUpdated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setBusyAction(`perm-${revokeTarget.id}`);
    setFeedback(null);
    try {
      const res = await api.deletePermission(file.id, revokeTarget.id);
      setPermissions(res.permissions);
      setRevokeTarget(null);
      setFeedback({ type: 'ok', text: 'Permission revoked.' });
      onUpdated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Revoke failed' });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-4xl max-h-[90dvh] rounded-xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-start sm:items-center justify-between gap-2 sm:gap-4 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">{file.name}</h2>
              <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                <span>{file.accountLabel || file.accountEmail}</span>
                <span aria-hidden="true">·</span>
                <span>{formatCategoryLabel(file.fileCategory)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {file.fileCategory === 'folder' ? 'Folder' : formatBytes(file.sizeBytes)}
                </span>
                <span aria-hidden="true">·</span>
                <span>Modified {formatRelativeDate(file.driveModifiedTime)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {file.fileCategory !== 'folder' && (
                <button
                  type="button"
                  onClick={() => api.downloadFile(file.id, file.name)}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                  title="Download file"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </button>
              )}
              {file.webViewLink && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(file.webViewLink || '');
                    setFeedback({ type: 'ok', text: 'Google Drive link copied to clipboard.' });
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                  title="Copy Google Drive link"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copy Drive Link</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Close file inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`px-6 py-2.5 text-xs border-b ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="lg:col-span-3 p-4 sm:p-6 bg-slate-50/50 flex flex-col justify-center min-h-[300px]">
              {loadingPreview ? (
                <div className="text-center text-xs text-slate-500">Loading preview from Drive...</div>
              ) : previewData?.previewType === 'dataUrl' &&
                previewData.dataUrl &&
                previewData.mimeType?.startsWith('image/') ? (
                <div className="flex flex-col items-center gap-3 w-full">
                  <div className="w-full max-h-[420px] overflow-auto rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center">
                    <img
                      src={previewData.dataUrl}
                      alt={file.name}
                      style={{ transform: `scale(${imageZoom})`, transformOrigin: 'center center' }}
                      className="max-h-[400px] w-auto object-contain transition-transform duration-150"
                    />
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2 py-1 shadow-xs text-xs">
                    <button
                      type="button"
                      onClick={() => setImageZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      className="p-1 text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100"
                      aria-label="Zoom out"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-2 font-mono-num text-[11px] text-slate-700">
                      {Math.round(imageZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setImageZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                      className="p-1 text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100"
                      aria-label="Zoom in"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    {imageZoom !== 1 && (
                      <button
                        type="button"
                        onClick={() => setImageZoom(1)}
                        className="p-1 text-slate-500 hover:text-slate-900 rounded-full hover:bg-slate-100"
                        aria-label="Reset zoom"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ) : previewData?.previewType === 'dataUrl' &&
                previewData.dataUrl &&
                previewData.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewData.dataUrl}
                  title={file.name}
                  className="w-full h-[460px] rounded-lg border border-slate-200 bg-white"
                />
              ) : previewData?.previewType === 'media' && (previewData.streamUrl || mediaBlobUrl) ? (
                (() => {
                  const activeMediaUrl = previewData.streamUrl
                    ? apiUrl(previewData.streamUrl)
                    : mediaBlobUrl!;
                  if (mediaStreamError) {
                    return (
                      <div className="rounded-xl bg-white border border-slate-200 p-6 text-center space-y-3">
                        <div className="text-sm font-semibold text-slate-900">{file.name}</div>
                        <p className="text-xs text-slate-500">
                          Your browser cannot decode this media format ({file.mimeType}) directly.
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => api.downloadFile(file.id, file.name)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Download</span>
                          </button>
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-full"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Open in Drive</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  }
                  if (previewData.mediaKind === 'image') {
                    return (
                      <div className="flex flex-col items-center gap-3 w-full">
                        <div className="w-full max-h-[420px] overflow-auto rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center">
                          <img
                            src={activeMediaUrl}
                            alt={file.name}
                            style={{ transform: `scale(${imageZoom})`, transformOrigin: 'center center' }}
                            className="max-h-[400px] w-auto object-contain transition-transform duration-150"
                          />
                        </div>
                      </div>
                    );
                  }
                  if (previewData.mediaKind === 'pdf') {
                    return (
                      <iframe
                        src={activeMediaUrl}
                        title={file.name}
                        className="w-full h-[460px] rounded-lg border border-slate-200 bg-white"
                      />
                    );
                  }
                  if (previewData.mediaKind === 'video') {
                    return (
                      <video
                        key={activeMediaUrl}
                        src={activeMediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        onError={() => setMediaStreamError(true)}
                        className="w-full max-h-[440px] rounded-lg border border-slate-200 bg-black"
                      />
                    );
                  }
                  return (
                    <div className="w-full rounded-xl bg-white border border-slate-200 p-6 flex flex-col items-center gap-4">
                      <div className="h-14 w-14 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                        <Music className="h-7 w-7" />
                      </div>
                      <div className="text-sm font-semibold text-slate-900 text-center truncate max-w-full">
                        {file.name}
                      </div>
                      <audio
                        key={activeMediaUrl}
                        src={activeMediaUrl}
                        controls
                        preload="metadata"
                        onError={() => setMediaStreamError(true)}
                        className="w-full max-w-md"
                      />
                    </div>
                  );
                })()
              ) : previewData?.previewType === 'text' ? (
                (() => {
                  const ext = (previewData.extension || '').toLowerCase();
                  const isHtml = ext === '.html' || ext === '.htm' || previewData.mimeType === 'text/html';
                  const isCsv = ext === '.csv' || previewData.mimeType === 'text/csv';
                  const content = previewData.textContent || '';
                  const lines = content.split('\n');
                  const parseCsvLine = (row: string): string[] => {
                    const cells: string[] = [];
                    let current = '';
                    let inQuotes = false;
                    for (let i = 0; i < row.length; i += 1) {
                      const ch = row[i];
                      if (ch === '"') {
                        if (inQuotes && row[i + 1] === '"') {
                          current += '"';
                          i += 1;
                        } else {
                          inQuotes = !inQuotes;
                        }
                      } else if (ch === ',' && !inQuotes) {
                        cells.push(current);
                        current = '';
                      } else {
                        current += ch;
                      }
                    }
                    cells.push(current);
                    return cells;
                  };
                  const csvRows = isCsv
                    ? lines.filter((l) => l.trim().length > 0).slice(0, 200).map(parseCsvLine)
                    : [];

                  return (
                    <div className="w-full flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/70 text-[11px] font-mono-num text-slate-700">
                            <Code2 className="h-3 w-3" />
                            {ext ? ext.replace('.', '').toUpperCase() : 'TEXT'}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono-num">
                            {lines.length} lines
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(isHtml || isCsv) && (
                            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[11px] font-medium">
                              <button
                                type="button"
                                onClick={() => setTextViewMode('rendered')}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                                  textViewMode === 'rendered' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                                }`}
                              >
                                <Eye className="h-3 w-3" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setTextViewMode('source')}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                                  textViewMode === 'source' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                                }`}
                              >
                                <Code2 className="h-3 w-3" />
                                <span>Source</span>
                              </button>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(content);
                              setCopiedSource(true);
                              setTimeout(() => setCopiedSource(false), 1800);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {copiedSource ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            <span>{copiedSource ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      {isHtml && textViewMode === 'rendered' ? (
                        <iframe
                          srcDoc={content}
                          sandbox=""
                          title={file.name}
                          className="w-full h-[420px] rounded-lg border border-slate-200 bg-white"
                        />
                      ) : isCsv && textViewMode === 'rendered' && csvRows.length > 0 ? (
                        <div className="w-full h-[420px] overflow-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 bg-slate-100 border-b border-slate-200">
                              <tr>
                                {csvRows[0].map((cell, ci) => (
                                  <th key={ci} className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">
                                    {cell}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {csvRows.slice(1).map((row, ri) => (
                                <tr key={ri} className="hover:bg-slate-50">
                                  {row.map((cell, ci) => (
                                    <td key={ci} className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="w-full h-[420px] overflow-auto rounded-lg border border-slate-200 bg-[#0F172A] text-slate-100 p-3 text-xs font-mono-num">
                          <table className="w-full border-collapse">
                            <tbody>
                              {lines.map((line, i) => (
                                <tr key={i} className="hover:bg-white/5">
                                  <td className="select-none pr-3 text-right text-slate-500 w-10 align-top">
                                    {i + 1}
                                  </td>
                                  <td className="whitespace-pre-wrap break-all text-slate-100">
                                    {line || ' '}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="rounded-xl bg-white border border-slate-200 p-6 text-center space-y-2">
                  <div className="text-sm font-semibold text-slate-900">{file.name}</div>
                  <div className="text-xs text-slate-500">
                    MIME Type: <span className="font-mono-num">{file.mimeType}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Owner: {file.ownerEmail || file.accountEmail}
                  </div>
                  <p className="text-xs text-slate-400 pt-2">
                    Download or export this file to view its full binary or Google Workspace contents locally.
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 p-5 space-y-6">
              <form onSubmit={handleRename} className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Pencil className="h-3.5 w-3.5 text-slate-400" />
                  <span>Rename File</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'rename' || renameValue.trim() === file.name}
                    className="px-3 h-9 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-40"
                  >
                    Save
                  </button>
                </div>
              </form>

              {sameAccountFolders.length > 0 && (
                <div className="space-y-2 pt-4 border-t border-slate-100">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <FolderInput className="h-3.5 w-3.5 text-slate-400" />
                    <span>Move Within {file.accountLabel || file.accountEmail}</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={moveTargetFolderId}
                      onChange={(e) => setMoveTargetFolderId(e.target.value)}
                      className="flex-1 h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Select destination folder...</option>
                      {sameAccountFolders.map((folder) => (
                        <option key={folder.driveFileId} value={folder.driveFileId}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleMove}
                      disabled={!moveTargetFolderId || busyAction === 'move'}
                      className="px-3 h-9 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                    >
                      Move
                    </button>
                  </div>
                </div>
              )}

              {file.fileCategory !== 'folder' && (
                <div className="space-y-2 pt-4 border-t border-slate-100">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                    <span>Copy (Same or Cross-Account)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={copyTargetAccountId}
                      onChange={(e) => setCopyTargetAccountId(Number(e.target.value))}
                      className="flex-1 h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.label || acc.email}
                          {acc.id === file.accountId ? ' (Current)' : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleCopy}
                      disabled={busyAction === 'copy'}
                      className="px-3 h-9 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-40"
                    >
                      {busyAction === 'copy' ? 'Copying...' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              {file.webViewLink && (
                <div className="space-y-2.5 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Share2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Send to Apps</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(() => {
                      const shareUrl = file.webViewLink || '';
                      const shareText = `${file.name} — ${shareUrl}`;
                      const encodedUrl = encodeURIComponent(shareUrl);
                      const encodedText = encodeURIComponent(shareText);
                      const encodedTitle = encodeURIComponent(file.name);

                      const appLinks = [
                        {
                          label: 'WhatsApp',
                          href: `https://wa.me/?text=${encodedText}`,
                          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
                        },
                        {
                          label: 'Facebook',
                          href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
                          cls: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100',
                        },
                        {
                          label: 'Telegram',
                          href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`,
                          cls: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
                        },
                        {
                          label: 'X / Twitter',
                          href: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
                          cls: 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200',
                        },
                        {
                          label: 'LinkedIn',
                          href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
                          cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
                        },
                        {
                          label: 'Email',
                          href: `mailto:?subject=${encodedTitle}&body=${encodedText}`,
                          cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
                        },
                      ];

                      return (
                        <>
                          {appLinks.map((app) => (
                            <a
                              key={app.label}
                              href={app.href}
                              target="_blank"
                              rel="noreferrer"
                              className={`inline-flex items-center px-2.5 py-1.5 text-[11px] font-medium border rounded-full transition-colors ${app.cls}`}
                            >
                              {app.label}
                            </a>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(shareUrl);
                              setFeedback({
                                type: 'ok',
                                text: 'Drive link copied — paste it in Instagram DM or Bio!',
                              });
                              window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
                            }}
                            className="inline-flex items-center px-2.5 py-1.5 text-[11px] font-medium border rounded-full bg-pink-50 text-pink-700 border-pink-200 hover:bg-pink-100 transition-colors"
                          >
                            Instagram
                          </button>
                          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.share({
                                    title: file.name,
                                    text: `Shared via DriveSphere: ${file.name}`,
                                    url: shareUrl,
                                  });
                                } catch {
                                  // User cancelled native share
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border rounded-full bg-white text-slate-700 border-slate-300 hover:bg-slate-50 transition-colors"
                            >
                              <Share2 className="h-3 w-3" />
                              <span>More Apps</span>
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}

              <div className="space-y-3 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Shield className="h-3.5 w-3.5 text-blue-600" />
                  <span>Google Drive Sharing & Permissions</span>
                </div>

                <form onSubmit={handleAddPermission} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={shareType}
                      onChange={(e) => setShareType(e.target.value as 'user' | 'anyone')}
                      className="h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="user">Specific User</option>
                      <option value="anyone">Anyone with Link</option>
                    </select>
                    <select
                      value={shareRole}
                      onChange={(e) =>
                        setShareRole(e.target.value as 'reader' | 'commenter' | 'writer')
                      }
                      className="h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="reader">Viewer</option>
                      <option value="commenter">Commenter</option>
                      <option value="writer">Editor</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    {shareType === 'user' ? (
                      <input
                        type="email"
                        value={shareEmail}
                        onChange={(e) => setShareEmail(e.target.value)}
                        placeholder="colleague@domain.com"
                        required
                        className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                      />
                    ) : (
                      <div className="flex-1 text-xs text-slate-500 px-1">
                        Grants access to anyone holding the Drive link
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={busyAction === 'share'}
                      className="inline-flex items-center gap-1 px-3 h-9 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-40"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </button>
                  </div>
                </form>

                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {loadingPerms ? (
                    <div className="text-xs text-slate-400">Loading permissions...</div>
                  ) : permissions.length === 0 ? (
                    <div className="text-xs text-slate-400">Private to account owner</div>
                  ) : (
                    permissions.map((perm) => (
                      <div
                        key={perm.id}
                        className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 truncate">
                            {perm.emailAddress ||
                              perm.displayName ||
                              (perm.type === 'anyone' ? 'Anyone with the link' : perm.type)}
                          </div>
                          <div className="text-[11px] text-slate-400">{perm.type}</div>
                        </div>
                        {perm.role === 'owner' ? (
                          <span className="text-[11px] font-medium text-slate-500">Owner</span>
                        ) : (
                          <div className="flex items-center gap-1 shrink-0">
                            <select
                              value={perm.role}
                              disabled={busyAction === `perm-${perm.id}`}
                              onChange={(e) =>
                                handleChangeRole(
                                  perm.id,
                                  e.target.value as 'reader' | 'commenter' | 'writer'
                                )
                              }
                              className="h-7 px-1.5 text-[11px] border border-slate-200 rounded bg-white"
                            >
                              <option value="reader">Viewer</option>
                              <option value="commenter">Commenter</option>
                              <option value="writer">Editor</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(perm)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                              aria-label="Revoke permission"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Google Drive Permission?"
        description={`Remove access for ${
          revokeTarget?.emailAddress || revokeTarget?.displayName || 'this entry'
        } on "${file.name}"?`}
        confirmLabel="Revoke Access"
        loading={Boolean(revokeTarget && busyAction === `perm-${revokeTarget.id}`)}
        onConfirm={handleConfirmRevoke}
        onCancel={() => setRevokeTarget(null)}
      />
    </>
  );
};
