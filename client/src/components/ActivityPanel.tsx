import React from 'react';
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
};

export const ActivityPanel: React.FC<ActivityPanelProps> = ({ logs, isLoading }) => {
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

  return (
    <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200">
        <h2 className="text-sm font-semibold text-slate-900">Audit & Synchronization Log</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Immutable log of multi-account OAuth events, incremental syncs, and Drive file operations
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
              <th className="py-2.5 pl-5 pr-3">Event</th>
              <th className="py-2.5 px-3">Target</th>
              <th className="py-2.5 px-3">Scope</th>
              <th className="py-2.5 pl-3 pr-5 text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50/80">
                <td className="py-3 pl-5 pr-3 font-medium text-slate-900 whitespace-nowrap">
                  {ACTION_LABELS[log.action] || log.action}
                </td>
                <td className="py-3 px-3 text-slate-700 max-w-xs truncate">
                  {log.targetName || log.targetId || '—'}
                </td>
                <td className="py-3 px-3 text-slate-500 capitalize whitespace-nowrap">
                  {log.targetType}
                </td>
                <td className="py-3 pl-3 pr-5 text-right text-slate-500 font-mono-num whitespace-nowrap">
                  {formatRelativeDate(log.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
