import React, { useState } from 'react';
import { Check, Edit2, KeyRound, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import type { ConnectedAccount } from '../lib/api.ts';
import { formatBytes, formatRelativeDate } from '../lib/format.ts';

interface AccountCardsProps {
  accounts: ConnectedAccount[];
  isLoading: boolean;
  syncingAccountId: number | null;
  onSyncAccount: (accountId: number, forceFull?: boolean) => void;
  onReconnectAccount: (email: string) => void;
  onDisconnectAccount: (account: ConnectedAccount) => void;
  onUpdateLabel: (accountId: number, label: string) => Promise<void>;
  onConnectNew: () => void;
  onFilterByAccount: (accountId: number) => void;
}

export const AccountCards: React.FC<AccountCardsProps> = ({
  accounts,
  isLoading,
  syncingAccountId,
  onSyncAccount,
  onReconnectAccount,
  onDisconnectAccount,
  onUpdateLabel,
  onConnectNew,
  onFilterByAccount,
}) => {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftLabel, setDraftLabel] = useState('');

  if (isLoading) {
    return (
      <div className="w-full rounded-xl bg-white border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 px-5 flex items-center gap-4 animate-pulse">
            <div className="h-9 w-9 rounded-full bg-slate-200 shrink-0" />
            <div className="h-4 w-48 bg-slate-200 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-10 text-center">
        <h3 className="text-base font-semibold text-slate-900">No Google Drive Accounts Linked</h3>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          Connect one or more personal Gmail or Google Workspace accounts to aggregate storage visibility and search files from a single workspace.
        </p>
        <button
          type="button"
          onClick={onConnectNew}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
        >
          <Plus className="h-4 w-4" />
          <span>Connect First Google Account</span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex-1 rounded-xl bg-white border border-slate-200 overflow-hidden">
      <div className="hidden lg:flex items-center gap-4 px-5 py-2.5 border-b border-slate-200 bg-[#F8FAFD] text-xs font-medium text-slate-500">
        <div className="flex-[2] min-w-0">Account</div>
        <div className="w-36 shrink-0">Status</div>
        <div className="w-24 shrink-0">Indexed</div>
        <div className="flex-[1.5] min-w-[200px]">Storage Quota</div>
        <div className="w-36 shrink-0">Last Sync</div>
        <div className="w-32 shrink-0 text-right">Actions</div>
      </div>

      <div className="divide-y divide-slate-100">
        {accounts.map((acc) => {
          const limit = acc.quotaLimitBytes || 0;
          const used = acc.quotaUsageBytes || 0;
          const available = acc.isUnlimitedQuota ? 0 : Math.max(0, limit - used);
          const pct =
            acc.isUnlimitedQuota || limit === 0
              ? 0
              : Math.min(100, Math.round((used / limit) * 1000) / 10);
          const isSyncing = syncingAccountId === acc.id || acc.syncState?.syncStatus === 'syncing';
          const needsReconnect = acc.status === 'token_expired' || acc.status === 'revoked';

          return (
            <div
              key={acc.id}
              className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-4 px-4 sm:px-5 py-3.5 hover:bg-[#F0F4F9] transition-colors"
            >
              {/* Account Column */}
              <div className="lg:flex-[2] min-w-0 flex items-center gap-3">
                {acc.avatarUrl ? (
                  <img
                    src={acc.avatarUrl}
                    alt={acc.displayName || acc.email}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full border border-slate-200 object-cover shrink-0"
                  />
                ) : (
                  <div
                    className="h-9 w-9 rounded-full flex items-center justify-center text-white text-sm font-semibold shrink-0"
                    style={{ backgroundColor: acc.colorTag }}
                  >
                    {acc.email[0]?.toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  {editingId === acc.id ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={draftLabel}
                        onChange={(e) => setDraftLabel(e.target.value)}
                        className="h-7 px-2 text-xs border border-blue-400 rounded focus:outline-none w-36"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateLabel(acc.id, draftLabel.trim());
                          setEditingId(null);
                        }}
                        className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                        aria-label="Save account nickname"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                        aria-label="Cancel rename"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: acc.colorTag }}
                        title="Account color identifier"
                      />
                      <button
                        type="button"
                        onClick={() => onFilterByAccount(acc.id)}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-600 truncate text-left"
                      >
                        {acc.label || acc.displayName || acc.email}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(acc.id);
                          setDraftLabel(acc.label || '');
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded shrink-0"
                        aria-label="Rename account nickname"
                      >
                        <Edit2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <div className="text-xs text-slate-500 truncate">{acc.email}</div>
                </div>
              </div>

              {/* Status Column */}
              <div className="lg:w-36 shrink-0 flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    needsReconnect
                      ? 'bg-amber-50 text-amber-700'
                      : acc.status === 'sync_error'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      needsReconnect
                        ? 'bg-amber-500'
                        : acc.status === 'sync_error'
                        ? 'bg-red-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  {needsReconnect ? 'Reconnect' : 'Connected'}
                </span>
              </div>

              {/* Indexed Files Column */}
              <div className="lg:w-24 shrink-0 text-xs font-mono-num text-slate-700">
                <span className="lg:hidden text-slate-400 mr-1">Indexed:</span>
                {acc.syncState?.filesIndexed ?? 0} files
              </div>

              {/* Storage Quota Column */}
              <div className="lg:flex-[1.5] lg:min-w-[200px]">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs mb-1">
                  <span className="font-mono-num font-medium text-slate-900">
                    {formatBytes(used, 2)} used
                  </span>
                  <span className="font-mono-num text-slate-500">
                    {acc.isUnlimitedQuota
                      ? 'Unlimited quota'
                      : `${formatBytes(available, 2)} free of ${formatBytes(limit, 2)}`}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${acc.isUnlimitedQuota ? 12 : Math.max(2, pct)}%`,
                      backgroundColor: pct > 88 ? '#DC2626' : acc.colorTag,
                    }}
                  />
                </div>
              </div>

              {/* Last Sync & Actions on mobile / separate columns on desktop */}
              <div className="flex items-center justify-between gap-2 lg:contents pt-2 border-t border-slate-100 lg:pt-0 lg:border-t-0">
                <div className="lg:w-36 shrink-0 text-[11px] text-slate-500 truncate">
                  {acc.syncState?.lastError ? (
                    <span className="text-red-600" title={acc.syncState.lastError}>
                      {acc.syncState.lastError}
                    </span>
                  ) : (
                    <span>
                      {acc.syncState?.syncMode === 'incremental' ? 'Incremental' : 'Full index'} ·{' '}
                      {formatRelativeDate(acc.lastSyncedAt)}
                    </span>
                  )}
                </div>

                <div className="lg:w-32 shrink-0 flex items-center justify-end gap-1">
                  {needsReconnect ? (
                    <button
                      type="button"
                      onClick={() => onReconnectAccount(acc.email)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors whitespace-nowrap"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Reconnect</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSyncAccount(acc.id)}
                      disabled={isSyncing}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                      title="Sync via Google Drive Changes API"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-blue-600' : ''}`} />
                      <span>{isSyncing ? 'Syncing' : 'Sync'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDisconnectAccount(acc)}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                    title="Disconnect account from DriveSphere"
                    aria-label={`Disconnect ${acc.email}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
