import type { DrivePermissionItem } from '../db/schema.ts';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export class DriveApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = 'DRIVE_API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  hd?: string;
}

export interface DriveAboutResponse {
  user?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
    permissionId?: string;
  };
  storageQuota?: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
    usageInDriveTrash?: string;
  };
}

export interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  parents?: string[];
  starred?: boolean;
  trashed?: boolean;
  shared?: boolean;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
  createdTime?: string;
  modifiedTime?: string;
  owners?: Array<{ emailAddress?: string; displayName?: string }>;
  permissions?: DrivePermissionItem[];
}

export function categorizeMimeType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower === 'application/vnd.google-apps.folder') return 'folder';
  if (
    lower === 'application/vnd.google-apps.document' ||
    lower.includes('wordprocessingml') ||
    lower === 'application/msword' ||
    lower === 'text/plain' ||
    lower === 'text/markdown' ||
    lower === 'application/rtf'
  ) {
    return 'document';
  }
  if (
    lower === 'application/vnd.google-apps.spreadsheet' ||
    lower.includes('spreadsheetml') ||
    lower === 'application/vnd.ms-excel' ||
    lower === 'text/csv'
  ) {
    return 'spreadsheet';
  }
  if (
    lower === 'application/vnd.google-apps.presentation' ||
    lower.includes('presentationml') ||
    lower === 'application/vnd.ms-powerpoint'
  ) {
    return 'presentation';
  }
  if (lower === 'application/pdf') return 'pdf';
  if (lower.startsWith('image/') || lower === 'application/vnd.google-apps.drawing') return 'image';
  if (lower.startsWith('video/')) return 'video';
  if (lower.startsWith('audio/')) return 'audio';
  if (
    lower.includes('zip') ||
    lower.includes('tar') ||
    lower.includes('gzip') ||
    lower.includes('rar') ||
    lower.includes('7z')
  ) {
    return 'archive';
  }
  return 'other';
}

export function getWorkspaceExportMime(mimeType: string): { exportMime: string; ext: string } | null {
  switch (mimeType) {
    case 'application/vnd.google-apps.document':
      return { exportMime: 'application/pdf', ext: '.pdf' };
    case 'application/vnd.google-apps.spreadsheet':
      return {
        exportMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ext: '.xlsx',
      };
    case 'application/vnd.google-apps.presentation':
      return {
        exportMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ext: '.pptx',
      };
    case 'application/vnd.google-apps.drawing':
      return { exportMime: 'image/png', ext: '.png' };
    default:
      return null;
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {},
  attempt = 0
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if ((response.status === 429 || response.status >= 500) && attempt < 3) {
    const jitter = Math.floor(Math.random() * 200);
    const delayMs = 500 * Math.pow(2, attempt) + jitter;
    await sleep(delayMs);
    return driveFetch(url, accessToken, init, attempt + 1);
  }

  if (!response.ok) {
    let message = `Google Drive API error (${response.status})`;
    let code = 'DRIVE_API_ERROR';
    try {
      const errBody = (await response.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      if (errBody.error?.message) {
        message = errBody.error.message;
      }
      if (errBody.error?.errors?.[0]?.reason) {
        code = errBody.error.errors[0].reason;
      }
    } catch {
      // Ignore non-JSON error body
    }
    if (response.status === 401) {
      throw new DriveApiError(
        'Google Drive session expired. Please reconnect your Google account.',
        401,
        'TOKEN_EXPIRED'
      );
    }
    if (
      response.status === 403 &&
      (code === 'insufficientFilePermissions' ||
        message.toLowerCase().includes('sufficient permissions'))
    ) {
      throw new DriveApiError(
        "You don't have Editor permission for this file (it is owned by another user or shared as View-only).",
        403,
        'INSUFFICIENT_FILE_PERMISSIONS'
      );
    }
    throw new DriveApiError(message, response.status, code);
  }

  return response;
}

export async function refreshGoogleAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresIn: number;
} | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !refreshToken) return null;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in ?? 3600,
  };
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const res = await driveFetch(GOOGLE_USERINFO_URL, accessToken);
  return (await res.json()) as GoogleUserInfo;
}

export async function fetchDriveAbout(accessToken: string): Promise<DriveAboutResponse> {
  const params = new URLSearchParams({
    fields: 'user(displayName,emailAddress,photoLink,permissionId),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/about?${params}`, accessToken);
  return (await res.json()) as DriveAboutResponse;
}

const FILE_FIELDS =
  'id,name,mimeType,size,parents,starred,trashed,shared,webViewLink,webContentLink,iconLink,thumbnailLink,createdTime,modifiedTime,owners(emailAddress,displayName),permissions(id,role,type,emailAddress,displayName,photoLink)';

export async function listDriveFilesPage(
  accessToken: string,
  pageToken?: string,
  pageSize = 100,
  queryOverride?: string
): Promise<{ files: DriveApiFile[]; nextPageToken?: string }> {
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    fields: `nextPageToken,files(${FILE_FIELDS})`,
    q: queryOverride || 'trashed = false',
    orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, accessToken);
  const data = (await res.json()) as { files?: DriveApiFile[]; nextPageToken?: string };
  return {
    files: data.files ?? [],
    nextPageToken: data.nextPageToken,
  };
}

export async function getChangesStartPageToken(accessToken: string): Promise<string> {
  const params = new URLSearchParams({ supportsAllDrives: 'true' });
  const res = await driveFetch(`${DRIVE_API_BASE}/changes/startPageToken?${params}`, accessToken);
  const data = (await res.json()) as { startPageToken: string };
  return data.startPageToken;
}

export interface DriveChangeItem {
  fileId: string;
  removed?: boolean;
  file?: DriveApiFile;
}

export async function listDriveChangesPage(
  accessToken: string,
  pageToken: string
): Promise<{
  changes: DriveChangeItem[];
  nextPageToken?: string;
  newStartPageToken?: string;
}> {
  const params = new URLSearchParams({
    pageToken,
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FILE_FIELDS}))`,
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/changes?${params}`, accessToken);
  const data = (await res.json()) as {
    changes?: DriveChangeItem[];
    nextPageToken?: string;
    newStartPageToken?: string;
  };
  return {
    changes: data.changes ?? [],
    nextPageToken: data.nextPageToken,
    newStartPageToken: data.newStartPageToken,
  };
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<DriveApiFile> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) metadata.parents = [parentId];

  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  return (await res.json()) as DriveApiFile;
}

export async function uploadDriveFileMultipart(
  accessToken: string,
  fileBuffer: Buffer,
  name: string,
  mimeType: string,
  parentId?: string
): Promise<DriveApiFile> {
  const boundary = `drivesphere_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metadata: Record<string, unknown> = {
    name,
    mimeType: mimeType || 'application/octet-stream',
  };
  if (parentId) metadata.parents = [parentId];

  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n--${boundary}\r\nContent-Type: ${mimeType || 'application/octet-stream'}\r\n\r\n`,
    'utf8'
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const bodyBuffer = Buffer.concat([preamble, fileBuffer, epilogue]);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_UPLOAD_BASE}/files?${params}`, accessToken, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: bodyBuffer,
  });

  return (await res.json()) as DriveApiFile;
}

export async function downloadDriveFileBuffer(
  accessToken: string,
  driveFileId: string,
  mimeType: string,
  exportMimeOverride?: string
): Promise<{ buffer: Buffer; contentType: string; extension: string }> {
  const exportInfo = getWorkspaceExportMime(mimeType);
  const targetExportMime = exportMimeOverride || exportInfo?.exportMime;
  if (exportInfo && targetExportMime) {
    const params = new URLSearchParams({ mimeType: targetExportMime });
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}/export?${params}`,
      accessToken
    );
    const arr = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arr),
      contentType: targetExportMime,
      extension: exportMimeOverride ? '' : exportInfo.ext,
    };
  }

  const params = new URLSearchParams({ alt: 'media', supportsAllDrives: 'true' });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?${params}`,
    accessToken
  );
  const arr = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    contentType: res.headers.get('content-type') || mimeType || 'application/octet-stream',
    extension: '',
  };
}

export async function updateDriveFileMetadata(
  accessToken: string,
  driveFileId: string,
  options: {
    name?: string;
    starred?: boolean;
    trashed?: boolean;
    addParents?: string;
    removeParents?: string;
  }
): Promise<DriveApiFile> {
  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  if (options.addParents) params.set('addParents', options.addParents);
  if (options.removeParents) params.set('removeParents', options.removeParents);

  const body: Record<string, unknown> = {};
  if (options.name !== undefined) body.name = options.name;
  if (options.starred !== undefined) body.starred = options.starred;
  if (options.trashed !== undefined) body.trashed = options.trashed;

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?${params}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  return (await res.json()) as DriveApiFile;
}

export async function copyDriveFileSameAccount(
  accessToken: string,
  driveFileId: string,
  name?: string,
  parentId?: string
): Promise<DriveApiFile> {
  const body: Record<string, unknown> = {};
  if (name) body.name = name;
  if (parentId) body.parents = [parentId];

  const params = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}/copy?${params}`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  return (await res.json()) as DriveApiFile;
}

export async function deleteDriveFilePermanent(
  accessToken: string,
  driveFileId: string
): Promise<void> {
  const params = new URLSearchParams({ supportsAllDrives: 'true' });
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?${params}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function listDrivePermissions(
  accessToken: string,
  driveFileId: string
): Promise<DrivePermissionItem[]> {
  const params = new URLSearchParams({
    fields: 'permissions(id,role,type,emailAddress,displayName,photoLink)',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}/permissions?${params}`,
    accessToken
  );
  const data = (await res.json()) as { permissions?: DrivePermissionItem[] };
  return data.permissions ?? [];
}

export async function createDrivePermission(
  accessToken: string,
  driveFileId: string,
  payload: {
    role: 'reader' | 'commenter' | 'writer';
    type: 'user' | 'group' | 'domain' | 'anyone';
    emailAddress?: string;
    domain?: string;
    sendNotificationEmail?: boolean;
  }
): Promise<DrivePermissionItem> {
  const params = new URLSearchParams({
    fields: 'id,role,type,emailAddress,displayName,photoLink',
    supportsAllDrives: 'true',
  });
  if (payload.type === 'user' || payload.type === 'group') {
    params.set('sendNotificationEmail', String(payload.sendNotificationEmail ?? true));
  }

  const body: Record<string, unknown> = {
    role: payload.role,
    type: payload.type,
  };
  if (payload.emailAddress) body.emailAddress = payload.emailAddress;
  if (payload.domain) body.domain = payload.domain;

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}/permissions?${params}`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  return (await res.json()) as DrivePermissionItem;
}

export async function updateDrivePermission(
  accessToken: string,
  driveFileId: string,
  permissionId: string,
  role: 'reader' | 'commenter' | 'writer'
): Promise<DrivePermissionItem> {
  const params = new URLSearchParams({
    fields: 'id,role,type,emailAddress,displayName,photoLink',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}/permissions/${encodeURIComponent(
      permissionId
    )}?${params}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    }
  );
  return (await res.json()) as DrivePermissionItem;
}

export async function deleteDrivePermission(
  accessToken: string,
  driveFileId: string,
  permissionId: string
): Promise<void> {
  const params = new URLSearchParams({ supportsAllDrives: 'true' });
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}/permissions/${encodeURIComponent(
      permissionId
    )}?${params}`,
    accessToken,
    { method: 'DELETE' }
  );
}
