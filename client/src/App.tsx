import React, { useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  EyeOff,
  HardDrive,
  Layers,
  Lock,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ConfirmationResult, User } from 'firebase/auth';
import {
  connectAdditionalGoogleAccount,
  logoutUser,
  sendPhoneOtp,
  signInPrimaryWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  subscribeAuthState,
  verifyPhoneOtp,
} from './lib/firebase.ts';
import {
  api,
  clearStoredAuthToken,
  getStoredAuthToken,
  type ConnectedAccount,
  type DriveFileItem,
} from './lib/api.ts';
import { Sidebar, type NavSection } from './components/Sidebar.tsx';
import { TopBar, type NotificationItem } from './components/TopBar.tsx';
import { StorageAnalytics } from './components/StorageAnalytics.tsx';
import { AccountCards } from './components/AccountCards.tsx';
import { FileExplorer, type BreadcrumbItem } from './components/FileExplorer.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import { FilePreviewModal } from './components/FilePreviewModal.tsx';
import { ActivityPanel } from './components/ActivityPanel.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { LegalPage } from './components/LegalPages.tsx';
import { SettingsPanel, type ThemeMode } from './components/SettingsPanel.tsx';
import { Toaster, type ToastItem } from './components/Toaster.tsx';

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
  const [hasLocalToken, setHasLocalToken] = useState<boolean>(() => Boolean(getStoredAuthToken()));
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authMethod, setAuthMethod] = useState<'email' | 'phone'>('email');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [registerName, setRegisterName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [phoneConfirmation, setPhoneConfirmation] = useState<ConfirmationResult | null>(null);

  const isAuthenticated = Boolean(firebaseUser) || hasLocalToken;

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState('modified');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('drivesphere_default_view');
      if (saved === 'grid' || saved === 'list') return saved;
    } catch {
      // ignore
    }
    return 'list';
  });
  const [pageSize, setPageSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('drivesphere_page_size'));
      if ([15, 25, 50, 100].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 25;
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('drivesphere_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'high-contrast' || saved === 'system') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'light';
  });
  const [page, setPage] = useState(1);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
  const [dontAskDeleteAgain, setDontAskDeleteAgain] = useState(false);
  const [skipDeleteConfirm, setSkipDeleteConfirm] = useState<boolean>(() => {
    try {
      return localStorage.getItem('drivesphere_skip_delete_confirm') === 'true';
    } catch {
      return false;
    }
  });
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectedAccount | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    try {
      const saved = localStorage.getItem('drivesphere_notifications');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 50);
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const [inactivityMinutes, setInactivityMinutes] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('drivesphere_inactivity_timeout_minutes');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 240) return parsed;
      }
    } catch {
      // ignore
    }
    return 15;
  });

  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = () => {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldUseDark =
        theme === 'dark' ||
        theme === 'high-contrast' ||
        (theme === 'system' && prefersDark);

      root.classList.add('theme-transition');
      root.classList.toggle('dark', shouldUseDark);
      root.classList.toggle('high-contrast', theme === 'high-contrast');
    };

    applyTheme();

    const fadeTimer = setTimeout(() => {
      root.classList.remove('theme-transition');
    }, 500);

    try {
      localStorage.setItem('drivesphere_theme', theme);
    } catch {
      // ignore
    }

    if (theme !== 'system' || typeof window.matchMedia !== 'function') {
      return () => clearTimeout(fadeTimer);
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => applyTheme();
    mq.addEventListener('change', onSystemChange);
    return () => {
      clearTimeout(fadeTimer);
      mq.removeEventListener('change', onSystemChange);
    };
  }, [theme]);

  const handleChangeTheme = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (isAuthenticated) {
      void api.updatePreferences({ theme: nextTheme }).catch(() => {});
    }
    pushToast('success', `Theme switched to ${nextTheme}.`);
  };

  const handleChangeDefaultView = (mode: 'list' | 'grid') => {
    setViewMode(mode);
    try {
      localStorage.setItem('drivesphere_default_view', mode);
    } catch {
      // ignore
    }
    if (isAuthenticated) {
      void api.updatePreferences({ defaultView: mode }).catch(() => {});
    }
    pushToast('success', `Default view set to ${mode}.`);
  };

  const handleChangePageSize = (size: number) => {
    setPageSize(size);
    setPage(1);
    try {
      localStorage.setItem('drivesphere_page_size', String(size));
    } catch {
      // ignore
    }
    if (isAuthenticated) {
      void api.updatePreferences({ pageSize: size }).catch(() => {});
    }
    pushToast('success', `Showing ${size} files per page.`);
  };

  const handleUpdatePasscode = async (passcode: string, currentPasscode?: string) => {
    try {
      await api.updatePasscode({ passcode, currentPasscode });
      await qc.invalidateQueries({ queryKey: ['me'] });
      pushToast('success', 'Workspace passcode updated.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update passcode');
      throw err;
    }
  };
  const handleUpdateInactivityMinutes = (minutes: number) => {
    setInactivityMinutes(minutes);
    try {
      localStorage.setItem('drivesphere_inactivity_timeout_minutes', String(minutes));
    } catch {
      // ignore
    }
    if (isAuthenticated) {
      void api.updatePreferences({ inactivityMinutes: minutes }).catch(() => {});
    }
    pushToast(
      'success',
      minutes === 0
        ? 'Inactivity auto-logout disabled.'
        : `Inactivity timeout set to ${minutes} minute(s).`
    );
  };
  const [legalRoute, setLegalRoute] = useState<'none' | 'privacy' | 'terms'>(() => {
    const p = window.location.pathname.toLowerCase();
    if (p === '/privacy' || p === '/privacy-policy') return 'privacy';
    if (p === '/terms' || p === '/terms-of-service') return 'terms';
    return 'none';
  });

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname.toLowerCase();
      if (p === '/privacy' || p === '/privacy-policy') setLegalRoute('privacy');
      else if (p === '/terms' || p === '/terms-of-service') setLegalRoute('terms');
      else setLegalRoute('none');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openLegalPage = (pageName: 'none' | 'privacy' | 'terms') => {
    const nextPath = pageName === 'privacy' ? '/privacy' : pageName === 'terms' ? '/terms' : '/';
    window.history.pushState({}, '', nextPath);
    setLegalRoute(pageName);
  };

  const dismissToast = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const pushNotification = (
    kind: NotificationItem['kind'],
    title: string,
    message: string
  ) => {
    const nextItem: NotificationItem = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      kind,
      title,
      message,
      createdAt: new Date().toISOString(),
      read: false,
    };
    setNotifications((prev) => {
      const updated = [nextItem, ...prev].slice(0, 50);
      try {
        localStorage.setItem('drivesphere_notifications', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const pushToast = (type: 'success' | 'error' | 'info', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => {
      if (prev.some((t) => t.type === type && t.text === text)) return prev;
      return [...prev.slice(-3), { id, type, text }];
    });
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);

    if (!text.startsWith('Downloading ')) {
      const lower = text.toLowerCase();
      const kind: NotificationItem['kind'] =
        type === 'error'
          ? 'error'
          : lower.includes('upload')
          ? 'upload'
          : lower.includes('folder')
          ? 'folder'
          : lower.includes('sync')
          ? 'sync'
          : lower.includes('download')
          ? 'download'
          : 'info';
      const title =
        kind === 'error'
          ? 'Action Failed'
          : kind === 'upload'
          ? 'File Upload'
          : kind === 'folder'
          ? 'Folder Activity'
          : kind === 'sync'
          ? 'Drive Sync'
          : kind === 'download'
          ? 'File Download'
          : 'Workspace Update';
      pushNotification(kind, title, text);
    }
  };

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
      if (!user && !getStoredAuthToken()) {
        qc.clear();
      }
    });
    return () => unsub();
  }, [qc]);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.getMe,
    enabled: isAuthenticated,
    retry: false,
  });

  useEffect(() => {
    const prefs = meQuery.data?.user?.preferences;
    if (!prefs) return;
    if (prefs.theme === 'light' || prefs.theme === 'dark' || prefs.theme === 'system') {
      setTheme(prefs.theme);
    }
    if (prefs.defaultView === 'list' || prefs.defaultView === 'grid') {
      setViewMode(prefs.defaultView);
    }
    if ([15, 25, 50, 100].includes(prefs.pageSize)) {
      setPageSize(prefs.pageSize);
    }
    if (Number.isFinite(prefs.inactivityMinutes) && prefs.inactivityMinutes >= 0) {
      setInactivityMinutes(prefs.inactivityMinutes);
    }
  }, [meQuery.data?.user?.id]);

  useEffect(() => {
    if (meQuery.isError && hasLocalToken && !firebaseUser) {
      clearStoredAuthToken();
      setHasLocalToken(false);
      qc.clear();
    }
  }, [meQuery.isError, hasLocalToken, firebaseUser, qc]);

  const accountsQuery = useQuery({
    queryKey: ['accounts'],
    queryFn: api.getAccounts,
    enabled: isAuthenticated,
  });

  const analyticsQuery = useQuery({
    queryKey: ['analytics', 'storage'],
    queryFn: api.getStorageAnalytics,
    enabled: isAuthenticated,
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
        pageSize,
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
        limit: pageSize,
      }),
    enabled: isAuthenticated,
  });

  const foldersQuery = useQuery({
    queryKey: ['folders-lookup'],
    queryFn: () => api.getFiles({ category: 'folder', limit: 100 }),
    enabled: Boolean(isAuthenticated && previewFile),
  });

  const activityQuery = useQuery({
    queryKey: ['activity'],
    queryFn: () => api.getActivityLogs(50),
    enabled: Boolean(isAuthenticated && activeSection === 'activity'),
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

  const handlePasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = loginId.trim();
    if (!trimmedEmail || !loginPassword) {
      setAuthError('Please enter both Email and password.');
      return;
    }

    setSigningIn(true);
    setAuthError(null);
    try {
      if (authMode === 'register') {
        await signUpWithEmail(trimmedEmail, loginPassword, registerName.trim() || undefined);
        pushToast('success', 'Firebase account created and signed in!');
      } else {
        await signInWithEmail(trimmedEmail, loginPassword);
        pushToast('success', 'Signed in with Email & Password.');
      }
      setLoginPassword('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['me'] }),
        invalidateWorkspaceData(),
      ]);
    } catch (err) {
      const friendly = err instanceof Error ? err.message : 'Authentication failed';
      setAuthError(friendly);
      pushToast('error', friendly);
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const { accessToken } = await signInPrimaryWithGoogle();
      if (accessToken) {
        const res = await api.connectAccount({ accessToken });
        await invalidateWorkspaceData();
        if (res.syncWarning) {
          pushToast('error', `Signed in & connected Drive, sync paused: ${res.syncWarning}`);
        } else {
          pushToast('success', 'Signed in with Google and connected your Drive!');
        }
      } else {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['me'] }),
          invalidateWorkspaceData(),
        ]);
        pushToast('success', 'Signed in with Google.');
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Google Sign-In failed';
      let friendly = raw;
      if (raw.includes('auth/unauthorized-domain')) {
        friendly = `This domain (${window.location.hostname}) is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
      } else if (raw.includes('auth/popup-blocked')) {
        friendly = 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
      } else if (raw.includes('auth/popup-closed-by-user')) {
        friendly = 'Sign-in popup was closed before completing authentication.';
      }
      setAuthError(friendly);
      pushToast('error', friendly);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneNumber.trim();
    if (!cleaned.startsWith('+') || cleaned.length < 8) {
      setAuthError('Enter phone number with country code (e.g. +919876543210).');
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      const confirmation = await sendPhoneOtp(cleaned, 'recaptcha-container');
      setPhoneConfirmation(confirmation);
      pushToast('info', `OTP sent to ${cleaned}`);
    } catch (err) {
      const friendly = err instanceof Error ? err.message : 'Failed to send OTP';
      setAuthError(friendly);
      pushToast('error', friendly);
    } finally {
      setSigningIn(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneConfirmation || !otpCode.trim()) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      await verifyPhoneOtp(phoneConfirmation, otpCode.trim());
      setPhoneConfirmation(null);
      setOtpCode('');
      pushToast('success', 'Phone number verified and signed in!');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['me'] }),
        invalidateWorkspaceData(),
      ]);
    } catch (err) {
      const friendly = err instanceof Error ? err.message : 'Invalid OTP code';
      setAuthError(friendly);
      pushToast('error', friendly);
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    clearStoredAuthToken();
    setHasLocalToken(false);
    setFirebaseUser(null);
    setAuthReady(true);
    qc.clear();
    await logoutUser().catch(() => {});
  };

  useEffect(() => {
    if (!isAuthenticated || inactivityMinutes <= 0) return;

    const timeoutMs = inactivityMinutes * 60_000;
    const warningLeadMs = 60_000;
    let logoutTimer: ReturnType<typeof setTimeout> | undefined;
    let warningTimer: ReturnType<typeof setTimeout> | undefined;
    let lastActivityAt = Date.now();

    const scheduleTimers = () => {
      if (logoutTimer) clearTimeout(logoutTimer);
      if (warningTimer) clearTimeout(warningTimer);

      if (timeoutMs > warningLeadMs) {
        warningTimer = setTimeout(() => {
          pushToast('info', 'No activity detected. Signing out in 60 seconds for security.');
        }, timeoutMs - warningLeadMs);
      }

      logoutTimer = setTimeout(() => {
        pushToast('info', `Signed out after ${inactivityMinutes} minute(s) of inactivity.`);
        void handleLogout();
      }, timeoutMs);
    };

    const onActivity = () => {
      const now = Date.now();
      if (now - lastActivityAt < 1000) return;
      lastActivityAt = now;
      scheduleTimers();
    };

    scheduleTimers();
    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const evt of events) {
      window.addEventListener(evt, onActivity, { passive: true });
    }

    return () => {
      if (logoutTimer) clearTimeout(logoutTimer);
      if (warningTimer) clearTimeout(warningTimer);
      for (const evt of events) {
        window.removeEventListener(evt, onActivity);
      }
    };
  }, [isAuthenticated, inactivityMinutes]);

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
      const nextStarred = !file.starred;
      await api.updateFile(file.id, { starred: nextStarred });
      await qc.invalidateQueries({ queryKey: ['files'] });
      pushToast(
        'success',
        nextStarred ? `Added "${file.name}" to Starred.` : `Removed "${file.name}" from Starred.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update star status');
    }
  };

  const handleDownloadFile = async (file: DriveFileItem) => {
    try {
      pushToast('info', `Downloading "${file.name}"...`);
      await api.downloadFile(file.id, file.name);
      pushNotification('download', 'File Downloaded', `Downloaded "${file.name}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleDropUpload = async (droppedFiles: File[], targetFolder?: DriveFileItem) => {
    if (accounts.length === 0) {
      pushToast('error', 'Connect a Google Drive account first before uploading files.');
      return;
    }
    const targetAccountId =
      targetFolder?.accountId ??
      activeParentContext?.accountId ??
      (selectedAccountId !== 'all' ? Number(selectedAccountId) : undefined) ??
      accounts.find((a) => a.status === 'connected')?.id ??
      accounts[0]?.id;

    if (!targetAccountId) {
      pushToast('error', 'No connected Google Drive account available for upload.');
      return;
    }

    const parentDriveId = targetFolder?.driveFileId ?? activeParentContext?.driveId;
    let uploadedCount = 0;
    try {
      for (const file of droppedFiles) {
        await api.uploadFile({ file, accountId: targetAccountId, parentDriveId });
        uploadedCount += 1;
      }
      await invalidateWorkspaceData();
      pushToast(
        'success',
        uploadedCount === 1
          ? `Uploaded "${droppedFiles[0].name}"${targetFolder ? ` into "${targetFolder.name}"` : ''}.`
          : `Uploaded ${uploadedCount} files${targetFolder ? ` into "${targetFolder.name}"` : ''}.`
      );
    } catch (err) {
      if (uploadedCount > 0) await invalidateWorkspaceData();
      pushToast('error', err instanceof Error ? err.message : 'Drag & drop upload failed');
    }
  };

  const handleChangeColor = async (file: DriveFileItem, color: string | null) => {
    try {
      await api.updateFile(file.id, { folderColor: color });
      await invalidateWorkspaceData();
      pushToast('success', color ? `Updated folder color for "${file.name}".` : `Reset folder color for "${file.name}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update folder color');
    }
  };

  const handleMoveFile = async (file: DriveFileItem, targetFolder: DriveFileItem) => {
    if (file.accountId !== targetFolder.accountId) {
      pushToast(
        'error',
        'Drag-and-drop move works within the same Google Drive. Use Share & details to copy across accounts.'
      );
      return;
    }
    try {
      await api.updateFile(file.id, {
        addParentId: targetFolder.driveFileId,
        removeParentId: file.parentDriveId || undefined,
      });
      await invalidateWorkspaceData();
      pushToast('success', `Moved "${file.name}" into "${targetFolder.name}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to move item');
    }
  };

  const handleRenameFile = async (file: DriveFileItem, newName: string) => {
    try {
      await api.updateFile(file.id, { name: newName });
      await invalidateWorkspaceData();
      pushToast('success', `Renamed to "${newName}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to rename item');
    }
  };

  const executeDeleteFile = async (target: DriveFileItem, permanent: boolean) => {
    setDeletingFile(true);
    try {
      await api.deleteFile(target.id, permanent);
      await invalidateWorkspaceData();
      pushToast(
        'success',
        permanent
          ? `Permanently deleted "${target.name}".`
          : `Moved "${target.name}" to Google Drive Trash.`
      );
      setDeleteFileTarget(null);
      setDeletePermanent(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingFile(false);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!deleteFileTarget) return;
    if (dontAskDeleteAgain) {
      setSkipDeleteConfirm(true);
      try {
        localStorage.setItem('drivesphere_skip_delete_confirm', 'true');
      } catch {
        // ignore
      }
    }
    await executeDeleteFile(deleteFileTarget, deletePermanent);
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

  if (legalRoute !== 'none') {
    return <LegalPage type={legalRoute} onBack={() => openLegalPage('none')} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#F8FAFD] flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500">Initializing DriveSphere...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[100dvh] bg-[#F8FAFD] flex flex-col justify-between pb-[env(safe-area-inset-bottom)]">
        <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="DriveSphere logo"
              className="h-9 w-9 rounded-lg object-contain shrink-0"
            />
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
                    Incremental Drive Changes API indexing with MongoDB &amp; Firebase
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

            <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-xs space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {authMethod === 'phone'
                    ? 'Sign in with Phone'
                    : authMode === 'login'
                    ? 'Sign in to DriveSphere'
                    : 'Create DriveSphere Account'}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {authMethod === 'phone'
                    ? 'Verify your mobile number via SMS OTP.'
                    : 'Use Email/Password, Google Sign-In, or Phone OTP via Firebase.'}
                </p>
              </div>

              {/* Continue with Google */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="gsi-material-button w-full"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg viewBox="0 0 48 48" style={{ display: 'block' }}>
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
                    Continue with Google
                  </span>
                </div>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs font-medium text-slate-400">or</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              {/* Auth Method Switcher: Email/Password vs Phone */}
              <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('email');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-md flex items-center justify-center gap-1.5 transition-colors ${
                    authMethod === 'email'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Email / Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('phone');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-md flex items-center justify-center gap-1.5 transition-colors ${
                    authMethod === 'phone'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>Phone OTP</span>
                </button>
              </div>

              {authMethod === 'email' ? (
                <form onSubmit={handlePasswordAuth} className="space-y-4">
                  <div className="flex items-center justify-end gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode(authMode === 'login' ? 'register' : 'login');
                        setAuthError(null);
                      }}
                      className="font-medium text-[#0B57D0] hover:underline"
                    >
                      {authMode === 'login'
                        ? 'Need an account? Create Account'
                        : 'Already have an account? Sign In'}
                    </button>
                  </div>

                  {authMode === 'register' && (
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Display Name (optional)
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        value={registerName}
                        onChange={(e) => setRegisterName(e.target.value)}
                        placeholder="e.g. Yuvraj Singh"
                        className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="auth-id"
                      type="email"
                      required
                      autoComplete="email"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder={authMode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                        className="w-full h-10 pl-3 pr-10 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {authError && (
                    <div
                      role="alert"
                      className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed"
                    >
                      {authError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={signingIn}
                    className="w-full h-10 rounded-lg bg-[#0B57D0] hover:bg-[#0842A0] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                  >
                    {signingIn
                      ? authMode === 'login'
                        ? 'Signing in...'
                        : 'Creating account...'
                      : authMode === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={phoneConfirmation ? handleVerifyPhoneOtp : handleSendPhoneOtp}
                  className="space-y-4"
                >
                  <div>
                    <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Phone Number (with country code)
                    </label>
                    <input
                      id="auth-phone"
                      type="tel"
                      required
                      disabled={Boolean(phoneConfirmation)}
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:opacity-60"
                    />
                  </div>

                  {phoneConfirmation && (
                    <div>
                      <label htmlFor="auth-otp" className="block text-xs font-medium text-slate-700 mb-1.5">
                        6-Digit OTP Code
                      </label>
                      <input
                        id="auth-otp"
                        type="text"
                        inputMode="numeric"
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="Enter OTP"
                        className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                      />
                    </div>
                  )}

                  {authError && (
                    <div
                      role="alert"
                      className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed"
                    >
                      {authError}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={signingIn}
                      className="flex-1 h-10 rounded-lg bg-[#0B57D0] hover:bg-[#0842A0] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                    >
                      {signingIn
                        ? 'Please wait...'
                        : phoneConfirmation
                        ? 'Verify OTP & Sign In'
                        : 'Send OTP'}
                    </button>
                    {phoneConfirmation && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhoneConfirmation(null);
                          setOtpCode('');
                        }}
                        className="h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Change
                      </button>
                    )}
                  </div>
                </form>
              )}

              <div id="recaptcha-container" />

              <div className="pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>
                  DriveSphere respects native Google Drive permissions and individual account quotas.
                </span>
              </div>
            </div>
          </div>
        </main>

        <footer className="py-4 px-6 border-t border-slate-200 bg-white flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
          <span>DriveSphere · Multi-Account Google Drive Management Platform</span>
          <span aria-hidden="true">·</span>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              openLegalPage('privacy');
            }}
            className="text-[#0B57D0] hover:underline"
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              openLegalPage('terms');
            }}
            className="text-[#0B57D0] hover:underline"
          >
            Terms of Service
          </a>
        </footer>
        <Toaster toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFD] flex">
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
        onOpenUpload={() => setUploadModalState({ open: true, tab: 'upload' })}
        onOpenNewFolder={() => setUploadModalState({ open: true, tab: 'folder' })}
        onOpenSettings={() => setSettingsOpen(true)}
        onSyncAll={handleSyncAll}
        syncingAll={syncingAll}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={(val) => {
            setSearchQuery(val);
            if (
              val.trim() &&
              activeSection !== 'files' &&
              activeSection !== 'starred' &&
              activeSection !== 'shared'
            ) {
              setActiveSection('files');
            }
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenUpload={() => setUploadModalState({ open: true, tab: 'upload' })}
          onOpenNewFolder={() => setUploadModalState({ open: true, tab: 'folder' })}
          onSyncAll={handleSyncAll}
          syncingAll={syncingAll}
          user={meQuery.data?.user ?? null}
          onLogout={handleLogout}
          hasAccounts={accounts.length > 0}
          notifications={notifications}
          onMarkNotificationRead={(id) => {
            setNotifications((prev) => {
              const updated = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
              try {
                localStorage.setItem('drivesphere_notifications', JSON.stringify(updated));
              } catch {
                // ignore
              }
              return updated;
            });
          }}
          onMarkAllNotificationsRead={() => {
            setNotifications((prev) => {
              const updated = prev.map((n) => ({ ...n, read: true }));
              try {
                localStorage.setItem('drivesphere_notifications', JSON.stringify(updated));
              } catch {
                // ignore
              }
              return updated;
            });
          }}
          onClearNotifications={() => {
            setNotifications([]);
            try {
              localStorage.removeItem('drivesphere_notifications');
            } catch {
              // ignore
            }
          }}
        />

        <main className="flex-1 px-3 pb-4 sm:px-6 max-w-[1440px] w-full mx-auto">
          <div className="rounded-2xl bg-white p-4 sm:p-6 h-[calc(100dvh-5rem)] flex flex-col overflow-hidden space-y-4">
          {activeSection === 'overview' && (
            <div className="flex-1 min-h-0 flex flex-col space-y-4">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-4">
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
                  className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-full transition-colors whitespace-nowrap"
                >
                  {connectingAccount ? 'Connecting...' : '+ Add Google Account'}
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                <StorageAnalytics
                  analytics={analyticsQuery.data}
                  isLoading={analyticsQuery.isLoading}
                />
              </div>
            </div>
          )}

          {(activeSection === 'files' ||
            activeSection === 'starred' ||
            activeSection === 'shared') && (
            <div className="flex-1 min-h-0 flex flex-col space-y-4">
              <div className="shrink-0">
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
                sectionMode={activeSection}
                searchQuery={debouncedSearch}
                onClearSearch={() => {
                  setSearchQuery('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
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
                  if (skipDeleteConfirm) {
                    void executeDeleteFile(file, false);
                    return;
                  }
                  setDontAskDeleteAgain(false);
                  setDeleteFileTarget(file);
                  setDeletePermanent(false);
                }}
                onOpenUpload={() => setUploadModalState({ open: true, tab: 'upload' })}
                onOpenNewFolder={
                  activeSection === 'files'
                    ? () => setUploadModalState({ open: true, tab: 'folder' })
                    : undefined
                }
                onDropUpload={activeSection === 'files' ? handleDropUpload : undefined}
                onMoveFile={handleMoveFile}
                onRenameFile={handleRenameFile}
                onChangeColor={handleChangeColor}
              />
            </div>
          )}

          {activeSection === 'accounts' && (
            <div className="flex-1 min-h-0 flex flex-col space-y-4">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Connected Apps &amp; Accounts</h1>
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
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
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
            </div>
          )}

          {activeSection === 'activity' && (
            <div className="flex-1 min-h-0 flex flex-col space-y-4">
              <div className="shrink-0">
                <h1 className="text-xl font-bold text-slate-900">Activity & Audit Logs</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Recorded account connections, sync operations, file mutations, and permission changes
                </p>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                <ActivityPanel
                  logs={activityQuery.data?.logs ?? []}
                  isLoading={activityQuery.isLoading}
                />
              </div>
            </div>
          )}

          </div>
        </main>
      </div>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-4xl h-[min(88dvh,640px)] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-base font-semibold text-slate-900">Settings</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <SettingsPanel
                theme={theme}
                onChangeTheme={handleChangeTheme}
                defaultView={viewMode}
                onChangeDefaultView={handleChangeDefaultView}
                pageSize={pageSize}
                onChangePageSize={handleChangePageSize}
                inactivityMinutes={inactivityMinutes}
                onUpdateInactivityMinutes={handleUpdateInactivityMinutes}
                onSyncAll={handleSyncAll}
                syncingAll={syncingAll}
                hasAccounts={accounts.length > 0}
                onUpdatePasscode={handleUpdatePasscode}
                user={meQuery.data?.user ?? null}
                onLogout={handleLogout}
              />
            </div>
          </div>
        </div>
      )}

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
        title={deletePermanent ? 'Permanently Delete File?' : 'Confirm to Delete?'}
        description={
          deleteFileTarget
            ? `Are you sure you want to ${
                deletePermanent ? 'permanently delete' : 'move to Google Drive Trash'
              } "${deleteFileTarget.name}" from ${
                deleteFileTarget.accountLabel || deleteFileTarget.accountEmail
              }?`
            : ''
        }
        confirmLabel={deletePermanent ? 'Delete Permanently' : 'Move to Trash'}
        loading={deletingFile}
        dontAskAgainChecked={dontAskDeleteAgain}
        onDontAskAgainChange={setDontAskDeleteAgain}
        dontAskAgainLabel="Don't ask again"
        onConfirm={handleConfirmDeleteFile}
        onCancel={() => {
          setDeleteFileTarget(null);
          setDeletePermanent(false);
          setDontAskDeleteAgain(false);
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

      {/* Mobile Floating "+" Action Button */}
      <button
        type="button"
        onClick={() =>
          accounts.length > 0
            ? setUploadModalState({ open: true, tab: 'upload' })
            : handleConnectAccount()
        }
        className="lg:hidden fixed right-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-30 h-14 w-14 rounded-2xl bg-[#C2E7FF] text-[#001D35] shadow-[0_4px_12px_rgba(0,0,0,0.2)] flex items-center justify-center active:scale-95 transition-transform"
        aria-label={accounts.length > 0 ? 'Upload file' : 'Add Google Account'}
      >
        <Plus className="h-6 w-6" />
      </button>

      <Toaster toasts={toasts} onDismiss={dismissToast} />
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
