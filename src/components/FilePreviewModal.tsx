import React, { useEffect, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  api,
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
    previewType: 'metadata' | 'text' | 'dataUrl';
    textContent?: string;
    dataUrl?: string;
    mimeType?: string;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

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

    let cancelled = false;
    setLoadingPreview(true);
    api
      .previewFile(file.id)
      .then((res) => {
        if (!cancelled) setPreviewData(res);
      })
      .catch(() => {})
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
        <div className="w-full max-w-4xl max-h-[90vh] rounded-xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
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

            <div className="flex items-center gap-2 shrink-0">
              {file.fileCategory !== 'folder' && (
                <button
                  type="button"
                  onClick={() => api.downloadFile(file.id, file.name)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              )}
              {file.webViewLink && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(file.webViewLink || '');
                    setFeedback({ type: 'ok', text: 'Google Drive link copied to clipboard.' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Copy Drive Link</span>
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
            <div className="lg:col-span-3 p-6 bg-slate-50/50 flex flex-col justify-center min-h-[280px]">
              {loadingPreview ? (
                <div className="text-center text-xs text-slate-500">Loading preview from Drive...</div>
              ) : previewData?.previewType === 'dataUrl' &&
                previewData.dataUrl &&
                previewData.mimeType?.startsWith('image/') ? (
                <img
                  src={previewData.dataUrl}
                  alt={file.name}
                  className="max-h-[420px] w-auto mx-auto rounded-lg border border-slate-200 object-contain bg-white"
                />
              ) : previewData?.previewType === 'dataUrl' &&
                previewData.dataUrl &&
                previewData.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewData.dataUrl}
                  title={file.name}
                  className="w-full h-[420px] rounded-lg border border-slate-200 bg-white"
                />
              ) : previewData?.previewType === 'text' ? (
                <pre className="w-full h-[380px] overflow-auto rounded-lg border border-slate-200 bg-white p-4 text-xs font-mono-num text-slate-800 whitespace-pre-wrap">
                  {previewData.textContent}
                </pre>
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
