import { getFreshIdToken } from './firebase.ts';

const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(/\/+$/, '');
export const apiUrl = (path: string) => `${API_BASE}${path}`;

export interface UserPreferences {
  theme: 'light' | 'dark' | 'high-contrast' | 'system';
  defaultView: 'list' | 'grid';
  pageSize: number;
  inactivityMinutes: number;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  hasPasscode: boolean;
  preferences?: UserPreferences;
  createdAt: string;
}

export interface SyncStateRecord {
  id: number;
  accountId: number;
  startPageToken: string | null;
  syncStatus: 'idle' | 'syncing' | 'completed' | 'error';
  syncMode: 'full' | 'incremental';
  filesIndexed: number;
  changesProcessed: number;
  retryCount: number;
  lastError: string | null;
  lastStartedAt: string | null;
  lastCompletedAt: string | null;
}

export interface ConnectedAccount {
  id: number;
  googleSub: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  accountType: 'personal' | 'workspace';
  domain: string | null;
  label: string | null;
  colorTag: string;
  scopes: string;
  tokenExpiresAt: string | null;
  quotaLimitBytes: number;
  quotaUsageBytes: number;
  quotaUsageInDriveBytes: number;
  quotaUsageInTrashBytes: number;
  isUnlimitedQuota: boolean;
  status: 'connected' | 'token_expired' | 'sync_error' | 'revoked';
  lastSyncedAt: string | null;
  createdAt: string;
  syncState: SyncStateRecord | null;
}

export interface DrivePermission {
  id: string;
  role: 'owner' | 'organizer' | 'fileOrganizer' | 'writer' | 'commenter' | 'reader';
  type: 'user' | 'group' | 'domain' | 'anyone';
  emailAddress?: string;
  displayName?: string;
  photoLink?: string;
}

export interface DriveFileItem {
  id: number;
  accountId: number;
  driveFileId: string;
  name: string;
  mimeType: string;
  fileCategory: string;
  sizeBytes: number;
  parentDriveId: string | null;
  starred: boolean;
  trashed: boolean;
  shared: boolean;
  webViewLink: string | null;
  webContentLink: string | null;
  iconLink: string | null;
  thumbnailLink: string | null;
  ownerEmail: string | null;
  permissionsSummary: DrivePermission[] | null;
  folderColor?: string | null;
  driveCreatedTime: string | null;
  driveModifiedTime: string | null;
  accountEmail: string;
  accountLabel: string | null;
  accountColor: string;
  accountType: string;
}

export interface StorageAnalyticsResponse {
  aggregate: {
    totalCapacityBytes: number;
    totalUsedBytes: number;
    totalAvailableBytes: number;
    totalInDriveBytes: number;
    totalInTrashBytes: number;
    hasUnlimitedAccount: boolean;
    accountCount: number;
    connectedCount: number;
  };
  perAccount: Array<{
    accountId: number;
    email: string;
    label: string | null;
    accountType: string;
    colorTag: string;
    status: string;
    isUnlimitedQuota: boolean;
    quotaLimitBytes: number;
    quotaUsageBytes: number;
    quotaUsageInDriveBytes: number;
    quotaUsageInTrashBytes: number;
    availableBytes: number;
    utilizationPercent: number;
  }>;
  totalFilesIndexed: number;
  categoryBreakdown: Array<{
    category: string;
    count: number;
    bytes: number;
  }>;
}

export interface AllocationRecommendation {
  recommendedAccountId: number | null;
  reason: string;
  candidates: Array<{
    accountId: number;
    email: string;
    label: string | null;
    accountType: string;
    colorTag: string;
    availableBytes: number;
    utilizationPercent: number;
    eligible: boolean;
    disqualificationReason?: string;
  }>;
}

export interface ActivityLogItem {
  id: number;
  accountId: number | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  details: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
}

const AUTH_TOKEN_STORAGE_KEY = 'drivesphere_auth_token';

export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string): void {
  try {
    localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredAuthToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = (await getFreshIdToken()) || getStoredAuthToken();
  if (!token) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const auth = await authHeaders();
  headers.set('Authorization', auth.Authorization);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(apiUrl(path), { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) message = err.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  login: async (payload: { identifier: string; password: string }) => {
    const res = await fetch(apiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: UserProfile;
      error?: string;
    };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error || 'Invalid ID or password');
    }
    setStoredAuthToken(data.token);
    return { token: data.token, user: data.user };
  },

  register: async (payload: {
    identifier: string;
    password: string;
    displayName?: string;
  }) => {
    const res = await fetch(apiUrl('/api/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: UserProfile;
      error?: string;
    };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error || 'Failed to create account');
    }
    setStoredAuthToken(data.token);
    return { token: data.token, user: data.user };
  },

  getMe: () => apiRequest<{ user: UserProfile }>('/api/me'),

  updatePreferences: (payload: Partial<UserPreferences>) =>
    apiRequest<{ preferences: UserPreferences }>('/api/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updatePasscode: (payload: { passcode: string; currentPasscode?: string }) =>
    apiRequest<{ updated: boolean }>('/api/security/passcode', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAccounts: () => apiRequest<{ accounts: ConnectedAccount[] }>('/api/accounts'),

  connectAccount: (payload: {
    accessToken: string;
    label?: string;
    colorTag?: string;
  }) =>
    apiRequest<{ account: ConnectedAccount; sync: unknown; syncWarning?: string | null }>(
      '/api/accounts/connect',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateAccount: (accountId: number, payload: { label?: string | null; colorTag?: string }) =>
    apiRequest<{ account: ConnectedAccount }>(`/api/accounts/${accountId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  disconnectAccount: (accountId: number) =>
    apiRequest<{ deleted: boolean }>(`/api/accounts/${accountId}`, {
      method: 'DELETE',
    }),

  getStorageAnalytics: () => apiRequest<StorageAnalyticsResponse>('/api/analytics/storage'),

  recommendDestination: (fileSizeBytes: number) =>
    apiRequest<{ recommendation: AllocationRecommendation }>(
      `/api/analytics/recommend-destination?fileSizeBytes=${Math.max(0, Math.floor(fileSizeBytes))}`
    ),

  getActivityLogs: (limit = 40) =>
    apiRequest<{ logs: ActivityLogItem[] }>(`/api/analytics/activity?limit=${limit}`),

  getFiles: (params: {
    q?: string;
    accountId?: string;
    category?: string;
    parentId?: string | null;
    starred?: boolean;
    shared?: boolean;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.accountId) sp.set('accountId', params.accountId);
    if (params.category) sp.set('category', params.category);
    if (params.parentId) sp.set('parentId', params.parentId);
    if (params.starred) sp.set('starred', 'true');
    if (params.shared) sp.set('shared', 'true');
    if (params.sortBy) sp.set('sortBy', params.sortBy);
    if (params.sortDir) sp.set('sortDir', params.sortDir);
    if (params.page) sp.set('page', String(params.page));
    if (params.limit) sp.set('limit', String(params.limit));
    return apiRequest<{
      files: DriveFileItem[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/files?${sp.toString()}`);
  },

  createFolder: (payload: { accountId: number; name: string; parentDriveId?: string }) =>
    apiRequest<{ folder: unknown }>('/api/files/folder', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadFile: async (payload: {
    file: File;
    accountId: number;
    parentDriveId?: string;
  }) => {
    const form = new FormData();
    form.append('file', payload.file);
    form.append('accountId', String(payload.accountId));
    if (payload.parentDriveId) {
      form.append('parentDriveId', payload.parentDriveId);
    }
    return apiRequest<{ file: unknown }>('/api/files/upload', {
      method: 'POST',
      body: form,
    });
  },

  downloadFile: async (fileId: number, fallbackName: string) => {
    const auth = await authHeaders();
    const res = await fetch(apiUrl(`/api/files/${fileId}/download`), {
      headers: { Authorization: auth.Authorization },
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Download failed');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  fetchFileBlobUrl: async (fileId: number): Promise<string> => {
    const auth = await authHeaders();
    const res = await fetch(apiUrl(`/api/files/${fileId}/download`), {
      headers: { Authorization: auth.Authorization },
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Failed to load media stream');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  previewFile: (fileId: number) =>
    apiRequest<{
      previewType: 'metadata' | 'text' | 'dataUrl' | 'media';
      mediaKind?: 'video' | 'audio' | 'image' | 'pdf';
      streamUrl?: string;
      textContent?: string;
      dataUrl?: string;
      mimeType?: string;
      extension?: string;
      file: DriveFileItem;
    }>(`/api/files/${fileId}/preview`),

  updateFile: (
    fileId: number,
    payload: {
      name?: string;
      starred?: boolean;
      addParentId?: string;
      removeParentId?: string;
      folderColor?: string | null;
    }
  ) =>
    apiRequest<{ file: unknown }>(`/api/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  copyFile: (
    fileId: number,
    payload: { targetAccountId?: number; targetParentDriveId?: string; newName?: string }
  ) =>
    apiRequest<{ file: unknown }>(`/api/files/${fileId}/copy`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFile: (fileId: number, permanent = false) =>
    apiRequest<{ deleted: boolean }>(`/api/files/${fileId}?permanent=${permanent}`, {
      method: 'DELETE',
    }),

  getPermissions: (fileId: number) =>
    apiRequest<{ permissions: DrivePermission[] }>(`/api/files/${fileId}/permissions`),

  addPermission: (
    fileId: number,
    payload: {
      role: 'reader' | 'commenter' | 'writer';
      type: 'user' | 'group' | 'domain' | 'anyone';
      emailAddress?: string;
      sendNotificationEmail?: boolean;
    }
  ) =>
    apiRequest<{ permissions: DrivePermission[] }>(`/api/files/${fileId}/permissions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePermission: (
    fileId: number,
    permissionId: string,
    role: 'reader' | 'commenter' | 'writer'
  ) =>
    apiRequest<{ permissions: DrivePermission[] }>(
      `/api/files/${fileId}/permissions/${encodeURIComponent(permissionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    ),

  deletePermission: (fileId: number, permissionId: string) =>
    apiRequest<{ permissions: DrivePermission[] }>(
      `/api/files/${fileId}/permissions/${encodeURIComponent(permissionId)}`,
      {
        method: 'DELETE',
      }
    ),

  syncAccount: (accountId: number, forceFull = false) =>
    apiRequest<{ sync: { mode: string; filesProcessed: number } }>(
      `/api/sync/${accountId}?full=${forceFull}`,
      { method: 'POST' }
    ),

  syncAllAccounts: (forceFull = false) =>
    apiRequest<{
      results: Array<{
        accountId: number;
        email: string;
        ok: boolean;
        mode?: string;
        filesProcessed?: number;
        error?: string;
      }>;
    }>(`/api/sync/all?full=${forceFull}`, { method: 'POST' }),
};
