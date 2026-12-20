import { connectMongo } from '../db/index.ts';
import {
  ConnectedAccountModel,
  DriveFileModel,
  SyncStateModel,
  getNextSequence,
} from '../db/schema.ts';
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
  await connectMongo();
  const account = await ConnectedAccountModel.findOne({ id: accountId, userId }).lean();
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
      await ConnectedAccountModel.updateOne(
        { id: account.id },
        {
          $set: {
            encryptedAccessToken: encryptToken(refreshed.accessToken),
            tokenExpiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
            status: 'connected',
          },
        }
      );
      return refreshed.accessToken;
    }
  }

  if (accessToken && account.status === 'connected' && !isExpired) {
    return accessToken;
  }

  await ConnectedAccountModel.updateOne(
    { id: account.id },
    { $set: { status: 'token_expired' } }
  );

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
  await connectMongo();

  const now = new Date();
  const deduped = new Map<string, ReturnType<typeof buildDriveFileRow>>();
  for (const file of files) {
    if (!file.id) continue;
    deduped.set(file.id, buildDriveFileRow(userId, accountId, ownerFallbackEmail, file, now));
  }

  const rows = Array.from(deduped.values());
  if (rows.length === 0) return 0;

  const existingDocs = await DriveFileModel.find({
    accountId,
    driveFileId: { $in: rows.map((r) => r.driveFileId) },
  })
    .select('driveFileId')
    .lean();
  const existingSet = new Set(existingDocs.map((d) => d.driveFileId));

  const ops = [];
  for (const row of rows) {
    const isNew = !existingSet.has(row.driveFileId);
    const nextId = isNew ? await getNextSequence('drive_files') : undefined;
    ops.push({
      updateOne: {
        filter: { accountId, driveFileId: row.driveFileId },
        update: {
          $set: row,
          ...(nextId !== undefined ? { $setOnInsert: { id: nextId } } : {}),
        },
        upsert: true,
      },
    });
  }

  const chunkSize = 100;
  for (let i = 0; i < ops.length; i += chunkSize) {
    await DriveFileModel.bulkWrite(ops.slice(i, i + chunkSize), { ordered: false });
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
  await connectMongo();
  const about = await fetchDriveAbout(accessToken);
  const quota = about.storageQuota || {};
  const hasLimit = Boolean(quota.limit);
  const limitBytes = quota.limit ? Number(quota.limit) : 0;
  const usageBytes = quota.usage ? Number(quota.usage) : 0;
  const driveBytes = quota.usageInDrive ? Number(quota.usageInDrive) : 0;
  const trashBytes = quota.usageInDriveTrash ? Number(quota.usageInDriveTrash) : 0;

  await ConnectedAccountModel.updateOne(
    { id: accountId },
    {
      $set: {
        isUnlimitedQuota: !hasLimit,
        quotaLimitBytes: Number.isFinite(limitBytes) ? limitBytes : 0,
        quotaUsageBytes: Number.isFinite(usageBytes) ? usageBytes : 0,
        quotaUsageInDriveBytes: Number.isFinite(driveBytes) ? driveBytes : 0,
        quotaUsageInTrashBytes: Number.isFinite(trashBytes) ? trashBytes : 0,
        status: 'connected',
        lastSyncedAt: new Date(),
      },
    }
  );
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
  await connectMongo();
  const account = await ConnectedAccountModel.findOne({ id: accountId, userId }).lean();
  if (!account) {
    throw new DriveApiError('Connected account not found', 404, 'ACCOUNT_NOT_FOUND');
  }

  const existingSync = await SyncStateModel.findOne({ accountId }).lean();
  const initialMode = forceFull || !existingSync?.startPageToken ? 'full' : 'incremental';

  if (existingSync) {
    await SyncStateModel.updateOne(
      { accountId },
      {
        $set: {
          syncStatus: 'syncing',
          syncMode: initialMode,
          lastStartedAt: new Date(),
          lastError: null,
        },
      }
    );
  } else {
    const syncId = await getNextSequence('sync_states');
    await SyncStateModel.create({
      id: syncId,
      accountId,
      userId,
      syncStatus: 'syncing',
      syncMode: initialMode,
      lastStartedAt: new Date(),
      lastError: null,
    });
  }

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
            await DriveFileModel.deleteMany({
              accountId,
              driveFileId: { $in: removedIds },
            });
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

      while (pages < 25) {
        const page = await listDriveFilesPage(accessToken, nextPageToken, 1000);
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
        await DriveFileModel.deleteMany({
          accountId,
          driveFileId: { $nin: Array.from(seenDriveIds) },
        });
      }
    }

    const totalIndexed = await DriveFileModel.countDocuments({ accountId });

    await SyncStateModel.updateOne(
      { accountId },
      {
        $set: {
          startPageToken: finalStartPageToken,
          syncStatus: 'completed',
          syncMode: mode,
          filesIndexed: totalIndexed,
          changesProcessed: filesProcessed,
          retryCount: 0,
          lastError: null,
          lastCompletedAt: new Date(),
        },
      }
    );

    await logActivity({
      userId,
      accountId,
      action: mode === 'full' ? 'sync.full' : 'sync.incremental',
      targetType: 'sync',
      targetId: String(accountId),
      targetName: account.email,
      details: { filesProcessed, totalIndexed },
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
      await ConnectedAccountModel.updateOne(
        { id: accountId },
        { $set: { status: 'token_expired' } }
      );
    }

    await SyncStateModel.updateOne(
      { accountId },
      {
        $set: {
          syncStatus: 'error',
          retryCount: (existingSync?.retryCount ?? 0) + 1,
          lastError: message,
        },
      }
    );

    throw error;
  }
}
