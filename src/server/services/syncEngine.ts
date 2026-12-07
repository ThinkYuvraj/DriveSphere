import { eq, and, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { connectedAccounts, driveFiles, syncStates } from '../../db/schema.ts';
import { decryptToken, encryptToken } from './crypto.ts';
import {
  categorizeMimeType,
  DriveApiError,
  type DriveApiFile,
  fetchDriveAbout,
  getChangesStartPageToken,
  listDriveChangesPage,
  listDriveFilesPage,
  refreshGoogleAccessToken,
} from './driveClient.ts';
import { logActivity } from './auditLogger.ts';

function safeDate(iso?: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function buildDriveFileRow(
  userId: number,
  accountId: number,
  ownerFallbackEmail: string,
  file: DriveApiFile,
  now: Date
) {
  const sizeBytes = file.size ? Number(file.size) : 0;
  const parentDriveId = file.parents?.[0] ?? null;
  const ownerEmail = file.owners?.[0]?.emailAddress ?? ownerFallbackEmail;
  const category = categorizeMimeType(file.mimeType);

  return {
    userId,
    accountId,
    driveFileId: file.id,
    name: file.name || 'Untitled',
    mimeType: file.mimeType || 'application/octet-stream',
    fileCategory: category,
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes >= 0 ? sizeBytes : 0,
    parentDriveId,
    starred: Boolean(file.starred),
    trashed: Boolean(file.trashed),
    shared: Boolean(file.shared),
    webViewLink: file.webViewLink ?? null,
    webContentLink: file.webContentLink ?? null,
    iconLink: file.iconLink ?? null,
    thumbnailLink: file.thumbnailLink ?? null,
    ownerEmail,
    permissionsSummary: file.permissions ?? [],
    driveCreatedTime: safeDate(file.createdTime),
    driveModifiedTime: safeDate(file.modifiedTime),
    indexedAt: now,
  };
}

export async function resolveValidAccessToken(accountId: number, userId: number): Promise<string> {
  const rows = await db
    .select()
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.id, accountId), eq(connectedAccounts.userId, userId)))
    .limit(1);

  const account = rows[0];
  if (!account) {
    throw new DriveApiError('Connected account not found', 404, 'ACCOUNT_NOT_FOUND');
  }

  const accessToken = decryptToken(account.encryptedAccessToken);
  const expiresAt = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
  const isExpired = expiresAt > 0 && Date.now() > expiresAt - 60_000;

  if (accessToken && !isExpired && account.status === 'connected') {
    return accessToken;
  }

  const refreshToken = decryptToken(account.encryptedRefreshToken);
  if (refreshToken) {
    const refreshed = await refreshGoogleAccessToken(refreshToken);
    if (refreshed) {
      await db
        .update(connectedAccounts)
        .set({
          encryptedAccessToken: encryptToken(refreshed.accessToken),
          tokenExpiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
          status: 'connected',
          updatedAt: new Date(),
        })
        .where(eq(connectedAccounts.id, account.id));
      return refreshed.accessToken;
    }
  }

  if (accessToken && account.status === 'connected') {
    return accessToken;
  }

  throw new DriveApiError(
    `Session expired for ${account.email}. Click Reconnect on this account to refresh Google Drive access.`,
    401,
    'TOKEN_EXPIRED'
  );
}

export async function upsertDriveFilesBatch(
  userId: number,
  accountId: number,
  ownerFallbackEmail: string,
  files: DriveApiFile[]
): Promise<number> {
  if (files.length === 0) return 0;

  const now = new Date();
  const deduped = new Map<string, ReturnType<typeof buildDriveFileRow>>();
  for (const file of files) {
    if (!file.id) continue;
    deduped.set(file.id, buildDriveFileRow(userId, accountId, ownerFallbackEmail, file, now));
  }

  const rows = Array.from(deduped.values());
  const chunkSize = 100;

  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await db
      .insert(driveFiles)
      .values(chunk)
      .onConflictDoUpdate({
        target: [driveFiles.accountId, driveFiles.driveFileId],
        set: {
          name: sql`excluded.name`,
          mimeType: sql`excluded.mime_type`,
          fileCategory: sql`excluded.file_category`,
          sizeBytes: sql`excluded.size_bytes`,
          parentDriveId: sql`excluded.parent_drive_id`,
          starred: sql`excluded.starred`,
          trashed: sql`excluded.trashed`,
          shared: sql`excluded.shared`,
          webViewLink: sql`excluded.web_view_link`,
          webContentLink: sql`excluded.web_content_link`,
          iconLink: sql`excluded.icon_link`,
          thumbnailLink: sql`excluded.thumbnail_link`,
          ownerEmail: sql`excluded.owner_email`,
          permissionsSummary: sql`excluded.permissions_summary`,
          driveModifiedTime: sql`excluded.drive_modified_time`,
          indexedAt: sql`excluded.indexed_at`,
        },
      });
  }

  return rows.length;
}

export async function upsertDriveFileRecord(
  userId: number,
  accountId: number,
  ownerFallbackEmail: string,
  file: DriveApiFile
): Promise<void> {
  await upsertDriveFilesBatch(userId, accountId, ownerFallbackEmail, [file]);
}

export async function refreshAccountQuota(
  accountId: number,
  accessToken: string
): Promise<void> {
  const about = await fetchDriveAbout(accessToken);
  const quota = about.storageQuota || {};
  const hasLimit = Boolean(quota.limit);
  const limitBytes = quota.limit ? Number(quota.limit) : 0;
  const usageBytes = quota.usage ? Number(quota.usage) : 0;
  const driveBytes = quota.usageInDrive ? Number(quota.usageInDrive) : 0;
  const trashBytes = quota.usageInDriveTrash ? Number(quota.usageInDriveTrash) : 0;

  await db
    .update(connectedAccounts)
    .set({
      isUnlimitedQuota: !hasLimit,
      quotaLimitBytes: Number.isFinite(limitBytes) ? limitBytes : 0,
      quotaUsageBytes: Number.isFinite(usageBytes) ? usageBytes : 0,
      quotaUsageInDriveBytes: Number.isFinite(driveBytes) ? driveBytes : 0,
      quotaUsageInTrashBytes: Number.isFinite(trashBytes) ? trashBytes : 0,
      status: 'connected',
      lastSyncedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(connectedAccounts.id, accountId));
}

export async function syncAccountDrive(
  userId: number,
  accountId: number,
  forceFull = false
): Promise<{
  mode: 'full' | 'incremental';
  filesProcessed: number;
  startPageToken: string | null;
}> {
  const accountRows = await db
    .select()
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.id, accountId), eq(connectedAccounts.userId, userId)))
    .limit(1);

  const account = accountRows[0];
  if (!account) {
    throw new DriveApiError('Connected account not found', 404, 'ACCOUNT_NOT_FOUND');
  }

  const syncRows = await db
    .select()
    .from(syncStates)
    .where(eq(syncStates.accountId, accountId))
    .limit(1);
  const existingSync = syncRows[0];

  await db
    .insert(syncStates)
    .values({
      accountId,
      userId,
      syncStatus: 'syncing',
      syncMode: forceFull || !existingSync?.startPageToken ? 'full' : 'incremental',
      lastStartedAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: syncStates.accountId,
      set: {
        syncStatus: 'syncing',
        syncMode: forceFull || !existingSync?.startPageToken ? 'full' : 'incremental',
        lastStartedAt: new Date(),
        lastError: null,
        updatedAt: new Date(),
      },
    });

  try {
    const accessToken = await resolveValidAccessToken(accountId, userId);
    await refreshAccountQuota(accountId, accessToken);

    let mode: 'full' | 'incremental' =
      !forceFull && existingSync?.startPageToken ? 'incremental' : 'full';
    let filesProcessed = 0;
    let finalStartPageToken: string | null = existingSync?.startPageToken ?? null;

    if (mode === 'incremental' && finalStartPageToken) {
      try {
        let pageToken: string | undefined = finalStartPageToken;
        let pages = 0;
        while (pageToken && pages < 10) {
          const res = await listDriveChangesPage(accessToken, pageToken);
          const removedIds: string[] = [];
          const updatedFiles: DriveApiFile[] = [];

          for (const change of res.changes) {
            filesProcessed += 1;
            if (change.removed || !change.file || change.file.trashed) {
              removedIds.push(change.fileId);
            } else {
              updatedFiles.push(change.file);
            }
          }

          if (removedIds.length > 0) {
            await db
              .delete(driveFiles)
              .where(
                and(
                  eq(driveFiles.accountId, accountId),
                  inArray(driveFiles.driveFileId, removedIds)
                )
              );
          }

          if (updatedFiles.length > 0) {
            await upsertDriveFilesBatch(userId, accountId, account.email, updatedFiles);
          }

          if (res.newStartPageToken) {
            finalStartPageToken = res.newStartPageToken;
          }
          pageToken = res.nextPageToken;
          pages += 1;
        }
      } catch (err) {
        if (err instanceof DriveApiError && err.status === 410) {
          mode = 'full';
        } else {
          throw err;
        }
      }
    }

    if (mode === 'full') {
      finalStartPageToken = await getChangesStartPageToken(accessToken);
      let nextPageToken: string | undefined;
      let pages = 0;
      const seenDriveIds = new Set<string>();

      while (pages < 8) {
        const page = await listDriveFilesPage(accessToken, nextPageToken, 100);
        for (const file of page.files) {
          if (file.id) seenDriveIds.add(file.id);
        }
        filesProcessed += await upsertDriveFilesBatch(
          userId,
          accountId,
          account.email,
          page.files
        );
        nextPageToken = page.nextPageToken;
        pages += 1;
        if (!nextPageToken) break;
      }

      if (!nextPageToken && seenDriveIds.size > 0) {
        const existingFiles = await db
          .select({ id: driveFiles.id, driveFileId: driveFiles.driveFileId })
          .from(driveFiles)
          .where(eq(driveFiles.accountId, accountId));
        const staleIds = existingFiles
          .filter((row) => !seenDriveIds.has(row.driveFileId))
          .map((row) => row.id);
        for (let i = 0; i < staleIds.length; i += 200) {
          await db
            .delete(driveFiles)
            .where(inArray(driveFiles.id, staleIds.slice(i, i + 200)));
        }
      }
    }

    const totalIndexed = await db
      .select({ id: driveFiles.id })
      .from(driveFiles)
      .where(eq(driveFiles.accountId, accountId));

    await db
      .update(syncStates)
      .set({
        startPageToken: finalStartPageToken,
        syncStatus: 'completed',
        syncMode: mode,
        filesIndexed: totalIndexed.length,
        changesProcessed: filesProcessed,
        retryCount: 0,
        lastError: null,
        lastCompletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(syncStates.accountId, accountId));

    await logActivity({
      userId,
      accountId,
      action: mode === 'full' ? 'sync.full' : 'sync.incremental',
      targetType: 'sync',
      targetId: String(accountId),
      targetName: account.email,
      details: { filesProcessed, totalIndexed: totalIndexed.length },
    });

    return {
      mode,
      filesProcessed,
      startPageToken: finalStartPageToken,
    };
  } catch (error) {
    const isAuthError = error instanceof DriveApiError && error.status === 401;
    const causeMsg =
      error && typeof error === 'object' && 'cause' in error && error.cause instanceof Error
        ? error.cause.message
        : null;
    const rawMsg = error instanceof Error ? error.message : 'Sync failed';
    const message = causeMsg
      ? causeMsg.slice(0, 240)
      : rawMsg.startsWith('Failed query:')
      ? 'Database synchronization error. Please retry sync.'
      : rawMsg.slice(0, 240);

    if (isAuthError) {
      await db
        .update(connectedAccounts)
        .set({ status: 'token_expired', updatedAt: new Date() })
        .where(eq(connectedAccounts.id, accountId));
    }

    await db
      .update(syncStates)
      .set({
        syncStatus: 'error',
        retryCount: (existingSync?.retryCount ?? 0) + 1,
        lastError: message,
        updatedAt: new Date(),
      })
      .where(eq(syncStates.accountId, accountId));

    throw error;
  }
}
