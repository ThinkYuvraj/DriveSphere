import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Download,
  FolderPlus,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { UserProfile } from '../lib/api.ts';
import { formatRelativeDate } from '../lib/format.ts';

export interface NotificationItem {
  id: number;
  kind: 'download' | 'upload' | 'folder' | 'sync' | 'info' | 'error';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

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
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: number) => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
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
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClearNotifications,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!notifOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutsideClick);
    return () => window.removeEventListener('mousedown', onOutsideClick);
  }, [notifOpen]);

  const renderNotifIcon = (kind: NotificationItem['kind']) => {
    switch (kind) {
      case 'download':
        return <Download className="h-4 w-4 text-blue-600" />;
      case 'upload':
        return <Upload className="h-4 w-4 text-emerald-600" />;
      case 'folder':
        return <FolderPlus className="h-4 w-4 text-amber-600" />;
      case 'sync':
        return <RefreshCw className="h-4 w-4 text-indigo-600" />;
      case 'error':
        return <AlertCircle className="h-4 w-4 text-red-600" />;
      default:
        return <CheckCircle2 className="h-4 w-4 text-slate-600" />;
    }
  };

  return (
    <header className="sticky top-0 z-20 h-14 sm:h-16 bg-[#F8FAFD] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
      <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 max-w-2xl">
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
          <Search className="pointer-events-none absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 h-[17px] w-[17px] sm:h-[18px] sm:w-[18px] text-[#444746]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search in Drive"
            aria-label="Global cross-account file search"
            className="w-full h-10 sm:h-11 pl-10 sm:pl-11 pr-9 sm:pr-10 text-sm bg-[#E9EEF6] rounded-full text-[#1F1F1F] placeholder:text-[#444746] focus:outline-none focus:bg-white focus:shadow-[0_1px_3px_0_rgba(60,64,67,0.3),0_4px_8px_3px_rgba(60,64,67,0.12)] transition-all"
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

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
          className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload</span>
        </button>

        {/* Notifications Bell & Dropdown */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative p-2 text-[#444746] hover:text-[#1F1F1F] hover:bg-[#E9EEF6] rounded-full transition-colors"
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#0B57D0] text-white text-[10px] font-semibold flex items-center justify-center leading-none">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-16 sm:top-12 sm:w-96 rounded-2xl bg-white border border-slate-200 shadow-2xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                      title="Mark all as read"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Mark read</span>
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearNotifications}
                      className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                      title="Clear all notifications"
                      aria-label="Clear notifications"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Bell className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                    <div className="text-xs font-medium text-slate-700">No notifications yet</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      File downloads, uploads, folders, and sync alerts appear here.
                    </div>
                  </div>
                ) : (
                  notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onMarkNotificationRead(item.id)}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[#F0F4F9] transition-colors ${
                        !item.read ? 'bg-blue-50/35' : ''
                      }`}
                    >
                      <div className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                        {renderNotifIcon(item.kind)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {item.title}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono-num shrink-0">
                            {formatRelativeDate(item.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5 break-words">{item.message}</p>
                      </div>
                      {!item.read && (
                        <span className="h-2 w-2 rounded-full bg-[#0B57D0] shrink-0 mt-2" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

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
