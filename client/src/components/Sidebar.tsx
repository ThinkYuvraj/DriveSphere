import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  Cloud,
  FolderOpen,
  FolderPlus,
  Home,
  Link2,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Star,
  Upload,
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
  | 'activity'
  | 'settings';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  accounts: ConnectedAccount[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  onConnectAccount: () => void;
  connectingAccount: boolean;
  onOpenUpload: () => void;
  onOpenNewFolder: () => void;
  onOpenSettings: () => void;
  onSyncAll: () => void;
  syncingAll: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Home', icon: Home },
  { id: 'files', label: 'My Drive', icon: FolderOpen },
  { id: 'shared', label: 'Shared with me', icon: Share2 },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'accounts', label: 'Connected apps', icon: Link2 },
  { id: 'activity', label: 'Activity', icon: Activity },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  accounts,
  selectedAccountId,
  onSelectAccount,
  onConnectAccount,
  connectingAccount,
  onOpenUpload,
  onOpenNewFolder,
  onOpenSettings,
  onSyncAll,
  syncingAll,
  mobileOpen,
  onCloseMobile,
}) => {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [drivesOpen, setDrivesOpen] = useState(false);

  const totalUsedBytes = accounts.reduce((sum, a) => sum + (a.quotaUsageBytes || 0), 0);
  const totalLimitBytes = accounts.reduce(
    (sum, a) => sum + (a.isUnlimitedQuota ? 0 : a.quotaLimitBytes || 0),
    0
  );
  const hasUnlimited = accounts.some((a) => a.isUnlimitedQuota);
  const usagePercent =
    totalLimitBytes > 0 ? Math.min(100, Math.round((totalUsedBytes / totalLimitBytes) * 100)) : 0;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F8FAFD] w-64 select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 h-16 shrink-0">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo.png"
            alt="DriveSphere logo"
            className="h-8 w-8 rounded-lg object-contain shrink-0"
          />
          <span className="font-display text-[21px] font-medium tracking-tight text-[#444746] whitespace-nowrap">
            DriveSphere
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-full p-1.5 text-[#444746] hover:bg-[#E9EEF6]"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Google Drive "+ New" FAB */}
      <div className="px-4 pt-1 pb-3 relative">
        <button
          type="button"
          onClick={() => setNewMenuOpen((prev) => !prev)}
          className="inline-flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-white text-[#1F1F1F] text-sm font-medium shadow-[0_1px_3px_0_rgba(60,64,67,0.3),0_4px_8px_3px_rgba(60,64,67,0.15)] hover:bg-[#EDF2FA] hover:shadow-[0_2px_6px_0_rgba(60,64,67,0.3),0_6px_12px_4px_rgba(60,64,67,0.15)] transition-all cursor-pointer"
        >
          <Plus className="h-5 w-5 text-[#1F1F1F]" />
          <span>New</span>
        </button>

        {newMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setNewMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute left-4 top-14 z-30 w-56 rounded-xl bg-white py-2 shadow-xl border border-slate-200/80">
              <button
                type="button"
                disabled={accounts.length === 0}
                onClick={() => {
                  setNewMenuOpen(false);
                  onOpenNewFolder();
                  onCloseMobile();
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[#1F1F1F] hover:bg-[#F0F4F9] disabled:opacity-45 text-left"
              >
                <FolderPlus className="h-4 w-4 text-[#444746]" />
                <span>New folder</span>
              </button>
              <button
                type="button"
                disabled={accounts.length === 0}
                onClick={() => {
                  setNewMenuOpen(false);
                  onOpenUpload();
                  onCloseMobile();
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[#1F1F1F] hover:bg-[#F0F4F9] disabled:opacity-45 text-left"
              >
                <Upload className="h-4 w-4 text-[#444746]" />
                <span>File upload</span>
              </button>
              <div className="my-1.5 border-t border-slate-100" />
              <button
                type="button"
                disabled={connectingAccount}
                onClick={() => {
                  setNewMenuOpen(false);
                  onConnectAccount();
                  onCloseMobile();
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[#0B57D0] font-medium hover:bg-[#F0F4F9] disabled:opacity-45 text-left"
              >
                <Cloud className="h-4 w-4" />
                <span>{connectingAccount ? 'Connecting...' : 'Connect Google Drive'}</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Navigation Pills */}
      <nav className="flex-1 overflow-y-auto px-3 py-1 space-y-4">
        <div className="space-y-0.5">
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
                className={`w-full flex items-center gap-3.5 px-4 py-2 text-[14px] font-medium rounded-full transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#C2E7FF] text-[#001D35]'
                    : 'text-[#444746] hover:bg-[#E9EEF6]'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? 'text-[#001D35]' : 'text-[#444746]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Connected Drives Dropdown */}
        <div className="pt-3 border-t border-[#E1E3E1]">
          <button
            type="button"
            onClick={() => setDrivesOpen((v) => !v)}
            aria-expanded={drivesOpen}
            className="w-full flex items-center justify-between px-4 py-1.5 mb-1 rounded-full hover:bg-[#E9EEF6]/70 transition-colors"
          >
            <span className="text-xs font-medium text-[#444746]">Connected Drives</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-xs text-[#747775]">{accounts.length}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#747775] transition-transform duration-200 ${
                  drivesOpen ? 'rotate-180' : ''
                }`}
              />
            </div>
          </button>

          {drivesOpen && (
            <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectAccount('all');
                onSelectSection('accounts');
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-4 py-1.5 text-xs font-medium rounded-full transition-colors ${
                selectedAccountId === 'all'
                  ? 'bg-[#E9EEF6] text-[#1F1F1F]'
                  : 'text-[#444746] hover:bg-[#E9EEF6]/70'
              }`}
            >
              <span className="truncate">All Connected Accounts</span>
            </button>

            {accounts.map((acc) => {
              const isSelected = selectedAccountId === String(acc.id);
              const isConnected = acc.status === 'connected';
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
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-1.5 text-left rounded-full transition-colors ${
                    isSelected
                      ? 'bg-[#C2E7FF] text-[#001D35]'
                      : 'text-[#444746] hover:bg-[#E9EEF6]/70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-1 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.colorTag }}
                      title="Account color tag"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {acc.label || acc.email}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-num text-[11px] text-[#747775]">
                      {formatBytes(acc.quotaUsageBytes, 2)}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        isConnected ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                      title={isConnected ? 'Connected' : 'Disconnected / Reconnect required'}
                    />
                  </div>
                </button>
              );
            })}
            </div>
          )}
        </div>
      </nav>

      {/* Compact Storage & Quick Actions Card */}
      <div className="px-3 pb-3 pt-1 shrink-0">
        <div className="rounded-2xl bg-white border border-[#E1E3E1] p-3 space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-[#1F1F1F] font-medium">
              <Cloud className="h-4 w-4 text-[#444746]" />
              <span>Storage</span>
            </div>
            <span className="font-mono-num text-[11px] text-[#444746] truncate">
              {accounts.length === 0
                ? '0 B'
                : hasUnlimited
                ? `${formatBytes(totalUsedBytes, 2)} (Unlimited)`
                : `${formatBytes(totalUsedBytes, 2)} / ${formatBytes(totalLimitBytes, 2)}`}
            </span>
          </div>

          <div className="h-1.5 w-full rounded-full bg-[#E1E3E1] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0B57D0] transition-all"
              style={{ width: `${Math.max(accounts.length > 0 ? 4 : 0, usagePercent)}%` }}
            />
          </div>

          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={onConnectAccount}
              disabled={connectingAccount}
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium text-[#0B57D0] border border-[#747775]/40 hover:bg-[#E9EEF6] rounded-full transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>{connectingAccount ? 'Connecting...' : 'Add account'}</span>
            </button>

            <button
              type="button"
              onClick={onSyncAll}
              disabled={accounts.length === 0 || syncingAll}
              title="Sync all connected accounts"
              aria-label="Sync all connected accounts"
              className="h-8 w-8 inline-flex items-center justify-center rounded-full border border-[#747775]/40 text-[#444746] hover:text-[#0B57D0] hover:bg-[#E9EEF6] transition-colors disabled:opacity-45 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin text-[#0B57D0]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onCloseMobile();
              }}
              title="Settings"
              aria-label="Open settings"
              className="h-8 w-8 inline-flex items-center justify-center rounded-full border border-[#747775]/40 text-[#444746] hover:text-[#1F1F1F] hover:bg-[#E9EEF6] transition-colors shrink-0"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-[calc(100dvh/0.9)] sticky top-0">{sidebarContent}</aside>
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
