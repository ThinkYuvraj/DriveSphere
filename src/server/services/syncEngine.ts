import { eq, and } from 'drizzle-orm';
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

export async function upsertDriveFileRecord(
  userId: number,
  accountId: number,
  ownerFallbackEmail: string,
  file: DriveApiFile
): Promise<void> {
  const sizeBytes = file.size ? Number(file.size) : 0;
  const parentDriveId = file.parents?.[0] ?? null;
  const ownerEmail = file.owners?.[0]?.emailAddress ?? ownerFallbackEmail;
  const category = categorizeMimeType(file.mimeType);

  await db
    .insert(driveFiles)
    .values({
      userId,
      accountId,
      driveFileId: file.id,
      name: file.name,
      mimeType: file.mimeType,
      fileCategory: category,
      sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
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
      driveCreatedTime: file.createdTime ? new Date(file.createdTime) : null,
      driveModifiedTime: file.modifiedTime ? new Date(file.modifiedTime) : null,
      indexedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [driveFiles.accountId, driveFiles.driveFileId],
      set: {
        name: file.name,
        mimeType: file.mimeType,
        fileCategory: category,
        sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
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
        driveModifiedTime: file.modifiedTime ? new Date(file.modifiedTime) : null,
        indexedAt: new Date(),
      },
    });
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
          for (const change of res.changes) {
            filesProcessed += 1;
            if (change.removed || !change.file || change.file.trashed) {
              await db
                .delete(driveFiles)
                .where(
                  and(
                    eq(driveFiles.accountId, accountId),
                    eq(driveFiles.driveFileId, change.fileId)
                  )
                );
            } else {
              await upsertDriveFileRecord(userId, accountId, account.email, change.file);
            }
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
          seenDriveIds.add(file.id);
          await upsertDriveFileRecord(userId, accountId, account.email, file);
          filesProcessed += 1;
        }
        nextPageToken = page.nextPageToken;
        pages += 1;
        if (!nextPageToken) break;
      }

      if (!nextPageToken && seenDriveIds.size > 0) {
        const existingFiles = await db
          .select({ id: driveFiles.id, driveFileId: driveFiles.driveFileId })
          .from(driveFiles)
          .where(eq(driveFiles.accountId, accountId));
        for (const row of existingFiles) {
          if (!seenDriveIds.has(row.driveFileId)) {
            await db.delete(driveFiles).where(eq(driveFiles.id, row.id));
          }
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
    const message = error instanceof Error ? error.message : 'Sync failed';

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
