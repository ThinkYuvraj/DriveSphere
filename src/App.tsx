import React, { useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, Layers, Lock, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  connectAdditionalGoogleAccount,
  logoutUser,
  signInPrimaryWithGoogle,
  subscribeAuthState,
} from './lib/firebase.ts';
import { api, type ConnectedAccount, type DriveFileItem } from './lib/api.ts';
import { Sidebar, type NavSection } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { StorageAnalytics } from './components/StorageAnalytics.tsx';
import { AccountCards } from './components/AccountCards.tsx';
import { FileExplorer, type BreadcrumbItem } from './components/FileExplorer.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import { FilePreviewModal } from './components/FilePreviewModal.tsx';
import { ActivityPanel } from './components/ActivityPanel.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

function DriveSphereWorkspace() {
  const qc = useQueryClient();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState('modified');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [page, setPage] = useState(1);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [connectingAccount, setConnectingAccount] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState<number | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const [uploadModalState, setUploadModalState] = useState<{
    open: boolean;
    tab: 'upload' | 'folder';
  }>({ open: false, tab: 'upload' });
  const [previewFile, setPreviewFile] = useState<DriveFileItem | null>(null);
  const [deleteFileTarget, setDeleteFileTarget] = useState<DriveFileItem | null>(null);
  const [deletePermanent, setDeletePermanent] = useState(false);
  const [deletingFile, setDeletingFile] = useState(false);
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectedAccount | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const pushToast = (type: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const unsub = subscribeAuthState((user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        qc.clear();
      }
    });
    return () => unsub();
  }, [qc]);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.getMe,
    enabled: Boolean(firebaseUser),
  });

  const accountsQuery = useQuery({
    queryKey: ['accounts'],
    queryFn: api.getAccounts,
    enabled: Boolean(firebaseUser),
  });

  const analyticsQuery = useQuery({
    queryKey: ['analytics', 'storage'],
    queryFn: api.getStorageAnalytics,
    enabled: Boolean(firebaseUser),
  });

  const currentParentDriveId =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].driveId : null;
  const effectiveAccountId =
    breadcrumbs.length > 0
      ? String(breadcrumbs[breadcrumbs.length - 1].accountId)
      : selectedAccountId;

  const filesQuery = useQuery({
    queryKey: [
      'files',
      {
        q: debouncedSearch,
        accountId: effectiveAccountId,
        category: categoryFilter,
        parentId: debouncedSearch ? null : currentParentDriveId,
        starred: activeSection === 'starred',
        shared: activeSection === 'shared',
        sortBy,
        sortDir,
        page,
      },
    ],
    queryFn: () =>
      api.getFiles({
        q: debouncedSearch || undefined,
        accountId: effectiveAccountId,
        category: categoryFilter,
        parentId: debouncedSearch ? null : currentParentDriveId,
        starred: activeSection === 'starred',
        shared: activeSection === 'shared',
        sortBy,
        sortDir,
        page,
        limit: 25,
      }),
    enabled: Boolean(firebaseUser),
  });

  const foldersQuery = useQuery({
    queryKey: ['folders-lookup'],
    queryFn: () => api.getFiles({ category: 'folder', limit: 100 }),
    enabled: Boolean(firebaseUser && previewFile),
  });

  const activityQuery = useQuery({
    queryKey: ['activity'],
    queryFn: () => api.getActivityLogs(50),
    enabled: Boolean(firebaseUser && activeSection === 'activity'),
  });

  const accounts = accountsQuery.data?.accounts ?? [];

  const invalidateWorkspaceData = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['accounts'] }),
      qc.invalidateQueries({ queryKey: ['analytics'] }),
      qc.invalidateQueries({ queryKey: ['files'] }),
      qc.invalidateQueries({ queryKey: ['activity'] }),
    ]);
  };

  const handlePrimarySignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const { accessToken } = await signInPrimaryWithGoogle();
      if (accessToken) {
        const res = await api.connectAccount({ accessToken });
        await invalidateWorkspaceData();
        if (res.syncWarning) {
          pushToast('error', `Account connected, sync paused: ${res.syncWarning}`);
        } else {
          pushToast('success', 'Signed in and connected your primary Google Drive.');
        }
      } else {
        await invalidateWorkspaceData();
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Google Sign-In failed';
      let friendly = raw;
      if (raw.includes('auth/unauthorized-domain')) {
        friendly = `This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
      } else if (raw.includes('auth/popup-blocked')) {
        friendly = 'Sign-in popup was blocked by your browser. Please allow popups for this site and tap Sign in again.';
      } else if (raw.includes('auth/popup-closed-by-user')) {
        friendly = 'Sign-in popup was closed before completing authentication.';
      }
      setAuthError(friendly);
      pushToast('error', friendly);
    } finally {
      setSigningIn(false);
    }
  };

  const handleConnectAccount = async (loginHint?: string) => {
    setConnectingAccount(true);
    try {
      const { accessToken, email } = await connectAdditionalGoogleAccount(loginHint);
      const res = await api.connectAccount({ accessToken });
      await invalidateWorkspaceData();
      if (res.syncWarning) {
        pushToast('error', `Connected ${email || 'account'}, sync paused: ${res.syncWarning}`);
      } else {
        pushToast(
          'success',
          email ? `Connected ${email} and synced Google Drive.` : 'Google account connected.'
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to connect account';
      if (!message.includes('popup-closed-by-user')) {
        pushToast('error', message);
      }
    } finally {
      setConnectingAccount(false);
    }
  };

  const handleSyncAccount = async (accountId: number, forceFull = false) => {
    setSyncingAccountId(accountId);
    try {
      const res = await api.syncAccount(accountId, forceFull);
      await invalidateWorkspaceData();
      pushToast(
        'success',
        `Sync complete (${res.sync.mode}): processed ${res.sync.filesProcessed} updates.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncingAccountId(null);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await api.syncAllAccounts(false);
      await invalidateWorkspaceData();
      const succeeded = res.results.filter((r) => r.ok).length;
      const failed = res.results.length - succeeded;
      if (failed > 0) {
        pushToast(
          'error',
          `Synced ${succeeded} account(s). ${failed} account(s) require reconnection.`
        );
      } else {
        pushToast('success', `All ${succeeded} connected account(s) synced.`);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Batch sync failed');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleToggleStar = async (file: DriveFileItem) => {
    try {
      await api.updateFile(file.id, { starred: !file.starred });
      await qc.invalidateQueries({ queryKey: ['files'] });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update star status');
    }
  };

  const handleDownloadFile = async (file: DriveFileItem) => {
    try {
      await api.downloadFile(file.id, file.name);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!deleteFileTarget) return;
    setDeletingFile(true);
    try {
      await api.deleteFile(deleteFileTarget.id, deletePermanent);
      await invalidateWorkspaceData();
      pushToast(
        'success',
        deletePermanent
          ? `Permanently deleted "${deleteFileTarget.name}".`
          : `Moved "${deleteFileTarget.name}" to Google Drive Trash.`
      );
      setDeleteFileTarget(null);
      setDeletePermanent(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingFile(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget) return;
    setDisconnecting(true);
    try {
      await api.disconnectAccount(disconnectTarget.id);
      if (selectedAccountId === String(disconnectTarget.id)) {
        setSelectedAccountId('all');
      }
      await invalidateWorkspaceData();
      pushToast('success', `Disconnected ${disconnectTarget.email} from DriveSphere.`);
      setDisconnectTarget(null);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Disconnect failed');
    } finally {
      setDisconnecting(false);
    }
  };

  const activeParentContext = useMemo(() => {
    if (breadcrumbs.length === 0) return undefined;
    const last = breadcrumbs[breadcrumbs.length - 1];
    return { driveId: last.driveId, accountId: last.accountId };
  }, [breadcrumbs]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500">Initializing DriveSphere...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
        <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <HardDrive className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              DriveSphere
            </span>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Unified Google Drive Workspace
          </span>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div className="space-y-5">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
                Every Google Drive account, unified in one workspace.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed">
                Connect multiple personal Gmail and Google Workspace accounts to monitor aggregate storage capacity, search across drives, route uploads to free quota, and manage sharing permissions.
              </p>

              <div className="space-y-3 pt-2 text-sm text-slate-700">
                <div className="flex items-start gap-3">
                  <Layers className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    Independent quota tracking with smart upload destination recommendations
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <RefreshCw className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    Incremental Drive Changes API indexing stored in PostgreSQL
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    Encrypted OAuth token handling and strict per-user data isolation
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 p-8 shadow-xs space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Sign in to DriveSphere</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Authenticate with your primary Google account, then link unlimited additional Gmail or Workspace drives.
                </p>
              </div>

              <button
                type="button"
                onClick={handlePrimarySignIn}
                disabled={signingIn}
                className="gsi-material-button w-full"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </div>
              <span className="gsi-material-button-contents">
                    {signingIn ? 'Signing in...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>
                  DriveSphere respects native Google Drive permissions and individual account quotas.
                </span>
              </div>
            </div>
          </div>
        </main>

        <footer className="py-4 px-6 border-t border-slate-200 bg-white text-center text-xs text-slate-500">
          DriveSphere · Multi-Account Google Drive Management Platform
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          setBreadcrumbs([]);
          setPage(1);
        }}
        accounts={accounts}
        selectedAccountId={selectedAccountId}
        onSelectAccount={(accId) => {
          setSelectedAccountId(accId);
          setBreadcrumbs([]);
          setPage(1);
        }}
        onConnectAccount={() => handleConnectAccount()}
        connectingAccount={connectingAccount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={(val) => {
            setSearchQuery(val);
            if (val.trim() && (activeSection === 'accounts' || activeSection === 'activity')) {
              setActiveSection('files');
            }
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenUpload={() => setUploadModalState({ open: true, tab: 'upload' })}
          onOpenNewFolder={() => setUploadModalState({ open: true, tab: 'folder' })}
          onSyncAll={handleSyncAll}
          syncingAll={syncingAll}
          user={meQuery.data?.user ?? null}
          onLogout={logoutUser}
          hasAccounts={accounts.length > 0}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {activeSection === 'overview' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Storage & Workspace Overview</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Aggregate capacity across {accounts.length} connected Google Drive account(s)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleConnectAccount()}
                  disabled={connectingAccount}
                  className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  {connectingAccount ? 'Connecting...' : '+ Add Google Account'}
                </button>
              </div>

              <StorageAnalytics
                analytics={analyticsQuery.data}
                isLoading={analyticsQuery.isLoading}
              />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">Connected Accounts</h2>
                  <button
                    type="button"
                    onClick={() => setActiveSection('accounts')}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Manage all accounts
                  </button>
                </div>
                <AccountCards
                  accounts={accounts}
                  isLoading={accountsQuery.isLoading}
                  syncingAccountId={syncingAccountId}
                  onSyncAccount={handleSyncAccount}
                  onReconnectAccount={(email) => handleConnectAccount(email)}
                  onDisconnectAccount={(acc) => setDisconnectTarget(acc)}
                  onUpdateLabel={async (id, label) => {
                    await api.updateAccount(id, { label: label || null });
                    await invalidateWorkspaceData();
                    pushToast('success', 'Account label updated.');
                  }}
                  onConnectNew={() => handleConnectAccount()}
                  onFilterByAccount={(accId) => {
                    setSelectedAccountId(String(accId));
                    setActiveSection('files');
                    setBreadcrumbs([]);
                    setPage(1);
                  }}
                />
              </div>

              <div className="space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Recent Unified Files</h2>
                <FileExplorer
                  files={filesQuery.data?.files ?? []}
                  pagination={filesQuery.data?.pagination}
                  isLoading={filesQuery.isLoading}
                  accounts={accounts}
                  selectedAccountId={selectedAccountId}
                  onAccountFilterChange={(id) => {
                    setSelectedAccountId(id);
                    setBreadcrumbs([]);
                    setPage(1);
                  }}
                  categoryFilter={categoryFilter}
                  onCategoryFilterChange={(cat) => {
                    setCategoryFilter(cat);
                    setPage(1);
                  }}
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSortChange={(col) => {
                    if (sortBy === col) {
                      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                    } else {
                      setSortBy(col);
                      setSortDir(col === 'name' ? 'asc' : 'desc');
                    }
                    setPage(1);
                  }}
                  viewMode={viewMode}
                  onViewModeChange={setViewMode}
                  breadcrumbs={breadcrumbs}
                  onNavigateFolder={(folder) => {
                    setBreadcrumbs((prev) => [
                      ...prev,
                      {
                        driveId: folder.driveFileId,
                        name: folder.name,
                        accountId: folder.accountId,
                      },
                    ]);
                    setPage(1);
                  }}
                  onNavigateBreadcrumb={(idx) => {
                    if (idx < 0) {
                      setBreadcrumbs([]);
                    } else {
                      setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                    }
                    setPage(1);
                  }}
                  onPageChange={setPage}
                  onPreviewFile={setPreviewFile}
                  onToggleStar={handleToggleStar}
                  onDownloadFile={handleDownloadFile}
                  onRequestDelete={(file) => {
                    setDeleteFileTarget(file);
                    setDeletePermanent(false);
                  }}
                  onOpenUpload={() => setUploadModalState({ open: true, tab: 'upload' })}
                />
              </div>
            </>
          )}

          {(activeSection === 'files' ||
            activeSection === 'starred' ||
            activeSection === 'shared') && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  {activeSection === 'starred'
                    ? 'Starred Files'
                    : activeSection === 'shared'
                    ? 'Shared Across Accounts'
                    : 'Unified File Explorer'}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Browse, search, preview, share, and copy files across all linked Google Drives
                </p>
              </div>
              <FileExplorer
                files={filesQuery.data?.files ?? []}
                pagination={filesQuery.data?.pagination}
                isLoading={filesQuery.isLoading}
                accounts={accounts}
                selectedAccountId={selectedAccountId}
                onAccountFilterChange={(id) => {
                  setSelectedAccountId(id);
                  setBreadcrumbs([]);
                  setPage(1);
                }}
                categoryFilter={categoryFilter}
                onCategoryFilterChange={(cat) => {
                  setCategoryFilter(cat);
                  setPage(1);
                }}
                sortBy={sortBy}
                sortDir={sortDir}
                onSortChange={(col) => {
                  if (sortBy === col) {
                    setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                  } else {
                    setSortBy(col);
                    setSortDir(col === 'name' ? 'asc' : 'desc');
                  }
                  setPage(1);
                }}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                breadcrumbs={breadcrumbs}
                onNavigateFolder={(folder) => {
                  setBreadcrumbs((prev) => [
                    ...prev,
                    {
                      driveId: folder.driveFileId,
                      name: folder.name,
                      accountId: folder.accountId,
                    },
                  ]);
                  setPage(1);
                }}
                onNavigateBreadcrumb={(idx) => {
                  if (idx < 0) {
                    setBreadcrumbs([]);
                  } else {
                    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                  }
                  setPage(1);
                }}
                onPageChange={setPage}
                onPreviewFile={setPreviewFile}
                onToggleStar={handleToggleStar}
                onDownloadFile={handleDownloadFile}
                onRequestDelete={(file) => {
                  setDeleteFileTarget(file);
                  setDeletePermanent(false);
                }}
                onOpenUpload={() => setUploadModalState({ open: true, tab: 'upload' })}
              />
            </div>
          )}

          {activeSection === 'accounts' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Connected Accounts & Quotas</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Manage personal Gmail and Google Workspace drives, monitor quotas, and run incremental syncs
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleConnectAccount()}
                  disabled={connectingAccount}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  {connectingAccount ? 'Connecting...' : 'Connect Google Account'}
                </button>
              </div>
              <AccountCards
                accounts={accounts}
                isLoading={accountsQuery.isLoading}
                syncingAccountId={syncingAccountId}
                onSyncAccount={handleSyncAccount}
                onReconnectAccount={(email) => handleConnectAccount(email)}
                onDisconnectAccount={(acc) => setDisconnectTarget(acc)}
                onUpdateLabel={async (id, label) => {
                  await api.updateAccount(id, { label: label || null });
                  await invalidateWorkspaceData();
                  pushToast('success', 'Account label updated.');
                }}
                onConnectNew={() => handleConnectAccount()}
                onFilterByAccount={(accId) => {
                  setSelectedAccountId(String(accId));
                  setActiveSection('files');
                  setBreadcrumbs([]);
                  setPage(1);
                }}
              />
            </div>
          )}

          {activeSection === 'activity' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Activity & Audit Logs</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Recorded account connections, sync operations, file mutations, and permission changes
                </p>
              </div>
              <ActivityPanel
                logs={activityQuery.data?.logs ?? []}
                isLoading={activityQuery.isLoading}
              />
            </div>
          )}
        </main>
      </div>

      <UploadModal
        open={uploadModalState.open}
        initialTab={uploadModalState.tab}
        accounts={accounts}
        activeParentDriveId={activeParentContext?.driveId}
        activeParentAccountId={activeParentContext?.accountId}
        onClose={() => setUploadModalState((prev) => ({ ...prev, open: false }))}
        onCompleted={() => {
          invalidateWorkspaceData();
          pushToast(
            'success',
            uploadModalState.tab === 'upload'
              ? 'File uploaded to Google Drive.'
              : 'Folder created in Google Drive.'
          );
        }}
      />

      <FilePreviewModal
        file={previewFile}
        accounts={accounts}
        folders={foldersQuery.data?.files ?? []}
        onClose={() => setPreviewFile(null)}
        onUpdated={() => {
          invalidateWorkspaceData();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteFileTarget)}
        title={deletePermanent ? 'Permanently Delete File?' : 'Move File to Google Drive Trash?'}
        description={
          deleteFileTarget
            ? `Are you sure you want to ${
                deletePermanent ? 'permanently delete' : 'move to Trash'
              } "${deleteFileTarget.name}" from ${
                deleteFileTarget.accountLabel || deleteFileTarget.accountEmail
              }?`
            : ''
        }
        confirmLabel={deletePermanent ? 'Delete Permanently' : 'Move to Trash'}
        loading={deletingFile}
        onConfirm={handleConfirmDeleteFile}
        onCancel={() => {
          setDeleteFileTarget(null);
          setDeletePermanent(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(disconnectTarget)}
        title="Disconnect Google Account?"
        description={
          disconnectTarget
            ? `Disconnecting ${disconnectTarget.email} removes its indexed file metadata and encrypted tokens from DriveSphere. Your actual files in Google Drive remain untouched.`
            : ''
        }
        confirmLabel="Disconnect Account"
        loading={disconnecting}
        onConfirm={handleConfirmDisconnect}
        onCancel={() => setDisconnectTarget(null)}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 shadow-lg flex items-center justify-between gap-3 text-xs font-medium ${
            toast.type === 'success'
              ? 'bg-white border-emerald-200 text-emerald-800'
              : 'bg-white border-red-200 text-red-700'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <DriveSphereWorkspace />
    </QueryClientProvider>
  );
}
