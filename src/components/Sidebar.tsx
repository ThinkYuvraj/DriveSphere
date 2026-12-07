import React from 'react';
import {
  Activity,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  Plus,
  Share2,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { ConnectedAccount } from '../lib/api.ts';
import { formatBytes } from '../lib/format.ts';

export type NavSection =
  | 'overview'
  | 'files'
  | 'starred'
  | 'shared'
  | 'accounts'
  | 'activity';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  accounts: ConnectedAccount[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  onConnectAccount: () => void;
  connectingAccount: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'files', label: 'All Files', icon: FolderOpen },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'shared', label: 'Shared with Me', icon: Share2 },
  { id: 'accounts', label: 'Accounts & Quotas', icon: Users },
  { id: 'activity', label: 'Activity & Audit', icon: Activity },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  accounts,
  selectedAccountId,
  onSelectAccount,
  onConnectAccount,
  connectingAccount,
  mobileOpen,
  onCloseMobile,
}) => {
  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-64">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <HardDrive className="h-4 w-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            DriveSphere
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between px-3 mb-2">
            <span className="text-xs font-semibold text-slate-500">Connected Drives</span>
            <span className="font-mono-num text-xs text-slate-400">{accounts.length}</span>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectAccount('all');
                if (activeSection === 'accounts' || activeSection === 'activity') {
                  onSelectSection('files');
                }
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                selectedAccountId === 'all'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="truncate">All Connected Accounts</span>
            </button>

            {accounts.map((acc) => {
              const isSelected = selectedAccountId === String(acc.id);
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    onSelectAccount(String(acc.id));
                    if (activeSection === 'accounts' || activeSection === 'activity') {
                      onSelectSection('files');
                    }
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: acc.colorTag }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {acc.label || acc.email}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{acc.email}</div>
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                    {formatBytes(acc.quotaUsageBytes, 0)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={onConnectAccount}
          disabled={connectingAccount}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>{connectingAccount ? 'Connecting...' : 'Connect Account'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
