import React, { useState } from 'react';
import {
  Activity,
  Cloud,
  FolderOpen,
  FolderPlus,
  Home,
  Link2,
  Plus,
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
  { id: 'settings', label: 'Settings', icon: Settings },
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
  mobileOpen,
  onCloseMobile,
}) => {
  const [newMenuOpen, setNewMenuOpen] = useState(false);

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
          <svg
            viewBox="0 0 87.3 78"
            className="h-7 w-7 shrink-0"
            aria-hidden="true"
          >
            <path
              d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z"
              fill="#0066da"
            />
            <path
              d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z"
              fill="#00ac47"
            />
            <path
              d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z"
              fill="#ea4335"
            />
            <path
              d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z"
              fill="#00832d"
            />
            <path
              d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"
              fill="#2684fc"
            />
            <path
              d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z"
              fill="#ffba00"
            />
          </svg>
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

        {/* Connected Drives List */}
        <div className="pt-3 border-t border-[#E1E3E1]">
          <div className="flex items-center justify-between px-4 mb-1.5">
            <span className="text-xs font-medium text-[#444746]">Connected Drives</span>
            <span className="font-mono-num text-xs text-[#747775]">{accounts.length}</span>
          </div>

          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectAccount('all');
                if (activeSection === 'accounts' || activeSection === 'activity') {
                  onSelectSection('files');
                }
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
                  className={`w-full flex items-center justify-between gap-2 px-4 py-1.5 text-left rounded-full transition-colors ${
                    isSelected
                      ? 'bg-[#C2E7FF] text-[#001D35]'
                      : 'text-[#444746] hover:bg-[#E9EEF6]/70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.colorTag }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {acc.label || acc.email}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-[#747775] shrink-0">
                    {formatBytes(acc.quotaUsageBytes, 0)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Google Drive Style Storage Bar */}
      <div className="px-4 py-4 space-y-2.5 shrink-0">
        <div className="space-y-1.5 px-1">
          <div className="flex items-center gap-2 text-xs text-[#444746]">
            <Cloud className="h-4 w-4 text-[#444746]" />
            <span className="font-medium">Storage</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#E1E3E1] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0B57D0] transition-all"
              style={{ width: `${Math.max(accounts.length > 0 ? 4 : 0, usagePercent)}%` }}
            />
          </div>
          <div className="text-[11px] text-[#444746]">
            {accounts.length === 0
              ? 'No drives connected'
              : hasUnlimited
              ? `${formatBytes(totalUsedBytes, 1)} used (Unlimited)`
              : `${formatBytes(totalUsedBytes, 1)} of ${formatBytes(totalLimitBytes, 0)} used`}
          </div>
        </div>

        <button
          type="button"
          onClick={onConnectAccount}
          disabled={connectingAccount}
          className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0B57D0] border border-[#747775]/40 hover:bg-[#E9EEF6] rounded-full transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span>{connectingAccount ? 'Connecting...' : 'Add Google Account'}</span>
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
