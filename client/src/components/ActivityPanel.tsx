import React, { useState } from 'react';
import { Globe, Shield } from 'lucide-react';
import type { ActivityLogItem } from '../lib/api.ts';
import { formatRelativeDate } from '../lib/format.ts';

interface ActivityPanelProps {
  logs: ActivityLogItem[];
  isLoading: boolean;
}

const ACTION_LABELS: Record<string, string> = {
  'account.connected': 'Account Connected',
  'account.disconnected': 'Account Disconnected',
  'sync.full': 'Full Drive Index',
  'sync.incremental': 'Incremental Changes Sync',
  'file.uploaded': 'File Uploaded',
  'file.renamed': 'File Renamed',
  'file.moved': 'File Moved',
  'file.copied': 'File Copied',
  'file.starred': 'Star Updated',
  'file.deleted': 'File Removed',
  'folder.created': 'Folder Created',
  'permission.added': 'Permission Granted',
  'permission.updated': 'Permission Updated',
  'permission.removed': 'Permission Revoked',
  'security.passcode_updated': 'Workspace Passcode Updated',
  'auth.registered': 'Account Registered',
  'auth.logged_in': 'Signed In',
  'auth.session': 'Session Active',
};

const LOGIN_ACTIONS = new Set([
  'auth.registered',
  'auth.logged_in',
  'auth.session',
  'account.connected',
  'account.disconnected',
]);

export const ActivityPanel: React.FC<ActivityPanelProps> = ({ logs, isLoading }) => {
  const [tab, setTab] = useState<'all' | 'ip'>('all');
  if (isLoading) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
        ))}
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-10 text-center">
        <p className="text-sm font-medium text-slate-900">No Activity Recorded Yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Account connections, Changes API syncs, file uploads, and permission updates will appear here.
        </p>
      </div>
    );
  }

  const getScopeDotColor = (targetType: string) => {
    if (targetType === 'sync') return 'bg-blue-500';
    if (targetType === 'account') return 'bg-emerald-500';
    if (targetType === 'security') return 'bg-purple-500';
    return 'bg-amber-500';
  };

  const formatDetails = (details: Record<string, unknown> | null | undefined) => {
    if (!details) return null;
    if (typeof details.totalIndexed === 'number') {
      return `${details.totalIndexed.toLocaleString()} indexed`;
    }
    if (typeof details.filesProcessed === 'number') {
      return `${details.filesProcessed} updated`;
    }
    return null;
  };

  const loginLogs = logs.filter((l) => LOGIN_ACTIONS.has(l.action));
  const visibleLogs = tab === 'ip' ? loginLogs : logs;

  return (
    <div className="w-full rounded-xl bg-white border border-slate-200 overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Audit &amp; Synchronization Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable log of IP logins, multi-account OAuth events, incremental syncs, and Drive operations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#F0F4F9] p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setTab('all')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                tab === 'all' ? 'bg-white text-[#1F1F1F] shadow-xs' : 'text-[#444746]'
              }`}
            >
              All Logs ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ip')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                tab === 'ip' ? 'bg-white text-[#1F1F1F] shadow-xs' : 'text-[#444746]'
              }`}
            >
              <Shield className="h-3 w-3" />
              <span>IP &amp; Login Logs ({loginLogs.length})</span>
            </button>
          </div>
        </div>
      </div>
      <div className="divide-y divide-slate-100">
        {visibleLogs.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            No IP or login events recorded yet.
          </div>
        ) : (
          visibleLogs.map((log) => {
            const detailText = formatDetails(log.details);
            return (
              <div
                key={log.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 sm:px-5 py-3 hover:bg-[#F0F4F9] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${getScopeDotColor(log.targetType)}`}
                    aria-hidden="true"
                  />
                  <span className="text-xs sm:text-[13px] font-medium text-slate-900 whitespace-nowrap shrink-0">
                    {ACTION_LABELS[log.action] || log.action}
                  </span>
                  <span className="text-xs text-slate-500 truncate min-w-0">
                    {log.targetName || log.targetId || '—'}
                  </span>
                  {detailText && (
                    <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono-num bg-blue-50 text-blue-700 shrink-0">
                      {detailText}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
                  {log.ipAddress && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-num bg-slate-100 text-slate-700">
                      <Globe className="h-3 w-3 text-slate-400" />
                      {log.ipAddress}
                    </span>
                  )}
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F0F4F9] text-slate-600 capitalize">
                    {log.targetType}
                  </span>
                  <span className="text-xs text-slate-500 font-mono-num whitespace-nowrap text-right min-w-[3.25rem]">
                    {formatRelativeDate(log.createdAt)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
