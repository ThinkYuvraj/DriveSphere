import React from 'react';
import { FolderPlus, LogOut, Menu, RefreshCw, Search, Upload, X } from 'lucide-react';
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
    <header className="sticky top-0 z-20 h-16 bg-[#F8FAFD] px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 flex-1 min-w-0 max-w-2xl">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-full p-2 text-[#444746] hover:bg-[#E9EEF6] shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Google Drive Pill Search Bar */}
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#444746]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search in Drive"
            aria-label="Global cross-account file search"
            className="w-full h-11 pl-11 pr-10 text-sm bg-[#E9EEF6] rounded-full text-[#1F1F1F] placeholder:text-[#444746] focus:outline-none focus:bg-white focus:shadow-[0_1px_3px_0_rgba(60,64,67,0.3),0_4px_8px_3px_rgba(60,64,67,0.12)] transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#444746] hover:bg-[#DCE2EA]"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onSyncAll}
          disabled={!hasAccounts || syncingAll}
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#444746] hover:bg-[#E9EEF6] rounded-full disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          title="Sync all connected drives"
        >
          <RefreshCw className={`h-4 w-4 ${syncingAll ? 'animate-spin text-[#0B57D0]' : ''}`} />
          <span>{syncingAll ? 'Syncing...' : 'Sync'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenNewFolder}
          disabled={!hasAccounts}
          className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#444746] hover:bg-[#E9EEF6] rounded-full disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          title="Create new folder"
        >
          <FolderPlus className="h-4 w-4" />
          <span>New Folder</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          disabled={!hasAccounts}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload</span>
        </button>

        {user && (
          <div className="flex items-center gap-1.5 pl-2">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName || user.email}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full border border-[#E1E3E1] object-cover shrink-0"
              />
            ) : (
              <div
                className="h-8 w-8 rounded-full bg-[#0B57D0] text-white flex items-center justify-center text-xs font-semibold shrink-0"
                title={user.displayName || user.email}
              >
                {(user.displayName || user.email)[0]?.toUpperCase()}
              </div>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="p-2 text-[#444746] hover:text-[#1F1F1F] hover:bg-[#E9EEF6] rounded-full transition-colors"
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
