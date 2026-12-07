import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { connectedAccounts, syncStates } from '../../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { requireRole } from '../middleware/auth.ts';
import { parsePositiveIntParam, validateBody } from '../middleware/validate.ts';
import { encryptToken } from '../services/crypto.ts';
import { DriveApiError, fetchDriveAbout, fetchGoogleUserInfo } from '../services/driveClient.ts';
import { logActivity } from '../services/auditLogger.ts';
import { syncAccountDrive } from '../services/syncEngine.ts';

const router = Router();

const ACCOUNT_COLORS = ['#2563EB', '#0284C7', '#0D9488', '#4F46E5', '#D97706', '#059669'];

const connectAccountSchema = z.object({
  accessToken: z.string().min(10, 'Valid Google OAuth access token is required'),
  refreshToken: z.string().optional(),
  expiresIn: z.number().int().positive().max(86400).optional(),
  label: z.string().trim().max(60).optional(),
  colorTag: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  scopes: z.string().optional(),
});

const updateAccountSchema = z.object({
  label: z.string().trim().max(60).nullable().optional(),
  colorTag: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select({
        id: connectedAccounts.id,
        googleSub: connectedAccounts.googleSub,
        email: connectedAccounts.email,
        displayName: connectedAccounts.displayName,
        avatarUrl: connectedAccounts.avatarUrl,
        accountType: connectedAccounts.accountType,
        domain: connectedAccounts.domain,
        label: connectedAccounts.label,
        colorTag: connectedAccounts.colorTag,
        scopes: connectedAccounts.scopes,
        tokenExpiresAt: connectedAccounts.tokenExpiresAt,
        quotaLimitBytes: connectedAccounts.quotaLimitBytes,
        quotaUsageBytes: connectedAccounts.quotaUsageBytes,
        quotaUsageInDriveBytes: connectedAccounts.quotaUsageInDriveBytes,
        quotaUsageInTrashBytes: connectedAccounts.quotaUsageInTrashBytes,
        isUnlimitedQuota: connectedAccounts.isUnlimitedQuota,
        status: connectedAccounts.status,
        lastSyncedAt: connectedAccounts.lastSyncedAt,
        createdAt: connectedAccounts.createdAt,
      })
      .from(connectedAccounts)
      .where(eq(connectedAccounts.userId, userId))
      .orderBy(desc(connectedAccounts.createdAt));

    const syncList = await db
      .select()
      .from(syncStates)
      .where(eq(syncStates.userId, userId));
    const syncByAccount = new Map(syncList.map((s) => [s.accountId, s]));

    const accounts = rows.map((acc) => ({
      ...acc,
      syncState: syncByAccount.get(acc.id) ?? null,
    }));

    res.json({ accounts });
  } catch (error) {
    console.error('List accounts error:', error);
    res.status(500).json({ error: 'Failed to load connected accounts' });
  }
});

router.post('/connect', validateBody(connectAccountSchema), async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const { accessToken, refreshToken, expiresIn, label, colorTag, scopes } = req.body as z.infer<
      typeof connectAccountSchema
    >;

    const [userInfo, about] = await Promise.all([
      fetchGoogleUserInfo(accessToken),
      fetchDriveAbout(accessToken),
    ]);

    const email = userInfo.email || about.user?.emailAddress;
    if (!email || !userInfo.sub) {
      res.status(400).json({ error: 'Unable to verify Google account identity' });
      return;
    }

    const emailDomain = email.split('@')[1]?.toLowerCase() ?? null;
    const isWorkspace = Boolean(userInfo.hd) || (emailDomain !== 'gmail.com' && emailDomain !== 'googlemail.com');
    const quota = about.storageQuota || {};
    const hasLimit = Boolean(quota.limit);

    const existingCountRows = await db
      .select({ id: connectedAccounts.id })
      .from(connectedAccounts)
      .where(eq(connectedAccounts.userId, userId));

    const chosenColor =
      colorTag || ACCOUNT_COLORS[existingCountRows.length % ACCOUNT_COLORS.length];

    const expiresAt = new Date(Date.now() + (expiresIn ?? 3500) * 1000);

    const upserted = await db
      .insert(connectedAccounts)
      .values({
        userId,
        googleSub: userInfo.sub,
        email,
        displayName: userInfo.name || about.user?.displayName || null,
        avatarUrl: userInfo.picture || about.user?.photoLink || null,
        accountType: isWorkspace ? 'workspace' : 'personal',
        domain: userInfo.hd || emailDomain,
        label: label || (isWorkspace ? `${userInfo.hd || emailDomain} Workspace` : 'Personal Gmail'),
        colorTag: chosenColor,
        scopes: scopes || 'openid email profile https://www.googleapis.com/auth/drive',
        encryptedAccessToken: encryptToken(accessToken),
        encryptedRefreshToken: refreshToken ? encryptToken(refreshToken) : null,
        tokenExpiresAt: expiresAt,
        isUnlimitedQuota: !hasLimit,
        quotaLimitBytes: quota.limit ? Number(quota.limit) : 0,
        quotaUsageBytes: quota.usage ? Number(quota.usage) : 0,
        quotaUsageInDriveBytes: quota.usageInDrive ? Number(quota.usageInDrive) : 0,
        quotaUsageInTrashBytes: quota.usageInDriveTrash ? Number(quota.usageInDriveTrash) : 0,
        status: 'connected',
        lastSyncedAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [connectedAccounts.userId, connectedAccounts.googleSub],
        set: {
          email,
          displayName: userInfo.name || about.user?.displayName || null,
          avatarUrl: userInfo.picture || about.user?.photoLink || null,
          encryptedAccessToken: encryptToken(accessToken),
          ...(refreshToken ? { encryptedRefreshToken: encryptToken(refreshToken) } : {}),
          ...(label ? { label } : {}),
          ...(colorTag ? { colorTag } : {}),
          tokenExpiresAt: expiresAt,
          isUnlimitedQuota: !hasLimit,
          quotaLimitBytes: quota.limit ? Number(quota.limit) : 0,
          quotaUsageBytes: quota.usage ? Number(quota.usage) : 0,
          quotaUsageInDriveBytes: quota.usageInDrive ? Number(quota.usageInDrive) : 0,
          quotaUsageInTrashBytes: quota.usageInDriveTrash ? Number(quota.usageInDriveTrash) : 0,
          status: 'connected',
          lastSyncedAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning({
        id: connectedAccounts.id,
        googleSub: connectedAccounts.googleSub,
        email: connectedAccounts.email,
        displayName: connectedAccounts.displayName,
        avatarUrl: connectedAccounts.avatarUrl,
        accountType: connectedAccounts.accountType,
        domain: connectedAccounts.domain,
        label: connectedAccounts.label,
        colorTag: connectedAccounts.colorTag,
        quotaLimitBytes: connectedAccounts.quotaLimitBytes,
        quotaUsageBytes: connectedAccounts.quotaUsageBytes,
        quotaUsageInDriveBytes: connectedAccounts.quotaUsageInDriveBytes,
        quotaUsageInTrashBytes: connectedAccounts.quotaUsageInTrashBytes,
        isUnlimitedQuota: connectedAccounts.isUnlimitedQuota,
        status: connectedAccounts.status,
        lastSyncedAt: connectedAccounts.lastSyncedAt,
      });

    const account = upserted[0];

    await logActivity({
      userId,
      accountId: account.id,
      action: 'account.connected',
      targetType: 'account',
      targetId: String(account.id),
      targetName: account.email,
      details: { accountType: account.accountType },
      ipAddress: req.ip,
    });

    let syncResult: Awaited<ReturnType<typeof syncAccountDrive>> | null = null;
    let syncWarning: string | null = null;
    try {
      syncResult = await syncAccountDrive(userId, account.id, false);
    } catch (syncErr) {
      console.error('Initial account sync warning:', syncErr);
      syncWarning =
        syncErr instanceof Error
          ? syncErr.message
          : 'Initial file index partially completed. Click Sync to retry.';
    }

    res.status(201).json({
      account,
      sync: syncResult,
      syncWarning,
    });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Connect account error:', error);
    res.status(500).json({ error: 'Failed to connect Google Drive account' });
  }
});

router.patch('/:accountId', validateBody(updateAccountSchema), async (req: AuthRequest, res) => {
  try {
    const accountId = parsePositiveIntParam(req.params.accountId);
    if (!accountId) {
      res.status(400).json({ error: 'Invalid account ID' });
      return;
    }

    const userId = req.dbUser!.id;
    const { label, colorTag } = req.body as z.infer<typeof updateAccountSchema>;

    const updated = await db
      .update(connectedAccounts)
      .set({
        ...(label !== undefined ? { label } : {}),
        ...(colorTag !== undefined ? { colorTag } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(connectedAccounts.id, accountId), eq(connectedAccounts.userId, userId)))
      .returning({
        id: connectedAccounts.id,
        email: connectedAccounts.email,
        label: connectedAccounts.label,
        colorTag: connectedAccounts.colorTag,
      });

    if (!updated.length) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    res.json({ account: updated[0] });
  } catch (error) {
    console.error('Update account error:', error);
    res.status(500).json({ error: 'Failed to update account settings' });
  }
});

router.delete('/:accountId', requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const accountId = parsePositiveIntParam(req.params.accountId);
    if (!accountId) {
      res.status(400).json({ error: 'Invalid account ID' });
      return;
    }

    const userId = req.dbUser!.id;
    const deleted = await db
      .delete(connectedAccounts)
      .where(and(eq(connectedAccounts.id, accountId), eq(connectedAccounts.userId, userId)))
      .returning({ id: connectedAccounts.id, email: connectedAccounts.email });

    if (!deleted.length) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    await logActivity({
      userId,
      accountId: null,
      action: 'account.disconnected',
      targetType: 'account',
      targetId: String(accountId),
      targetName: deleted[0].email,
      ipAddress: req.ip,
    });

    res.json({ deleted: true, accountId });
  } catch (error) {
    console.error('Disconnect account error:', error);
    res.status(500).json({ error: 'Failed to disconnect account' });
  }
});

export default router;
