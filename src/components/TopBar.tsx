import React from 'react';
import { FolderPlus, LogOut, Menu, RefreshCw, Search, Upload } from 'lucide-react';
import type { UserProfile } from '../lib/api.ts';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenMobileMenu: () => void;
  onOpenUpload: () => void;
  onOpenNewFolder: () => void;
  onSyncAll: () => void;
  syncingAll: boolean;
  user: UserProfile | null;
  onLogout: () => void;
  hasAccounts: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  onSearchChange,
  onOpenMobileMenu,
  onOpenUpload,
  onOpenNewFolder,
  onSyncAll,
  syncingAll,
  user,
  onLogout,
  hasAccounts,
}) => {
  return (
    <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 flex-1 min-w-0 max-w-xl">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search files across all connected Google Drives..."
            aria-label="Global cross-account file search"
            className="w-full h-10 pl-9 pr-4 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
          />
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onSyncAll}
          disabled={!hasAccounts || syncingAll}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          title="Run incremental Changes API sync across all accounts"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin text-blue-600' : ''}`} />
          <span>{syncingAll ? 'Syncing...' : 'Sync All'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenNewFolder}
          disabled={!hasAccounts}
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>New Folder</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          disabled={!hasAccounts}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload</span>
        </button>

        {user && (
          <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName || user.email}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-semibold shrink-0">
                {(user.displayName || user.email)[0]?.toUpperCase()}
              </div>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              title={`Sign out (${user.email})`}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
