import { Router } from 'express';
import { z } from 'zod';
import { connectMongo } from '../db/index.ts';
import {
  ActivityLogModel,
  ConnectedAccountModel,
  DriveFileModel,
  SyncStateModel,
  getNextSequence,
} from '../db/schema.ts';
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
    await connectMongo();
    const userId = req.dbUser!.id;
    const rows = await ConnectedAccountModel.find({ userId })
      .select(
        'id googleSub email displayName avatarUrl accountType domain label colorTag scopes tokenExpiresAt quotaLimitBytes quotaUsageBytes quotaUsageInDriveBytes quotaUsageInTrashBytes isUnlimitedQuota status lastSyncedAt createdAt'
      )
      .sort({ createdAt: -1 })
      .lean();

    const syncList = await SyncStateModel.find({ userId }).lean();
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
    await connectMongo();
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
    const isWorkspace =
      Boolean(userInfo.hd) || (emailDomain !== 'gmail.com' && emailDomain !== 'googlemail.com');
    const quota = about.storageQuota || {};
    const hasLimit = Boolean(quota.limit);

    const existing = await ConnectedAccountModel.findOne({ userId, googleSub: userInfo.sub }).lean();
    const expiresAt = new Date(Date.now() + (expiresIn ?? 3500) * 1000);

    let account;
    if (existing) {
      account = await ConnectedAccountModel.findOneAndUpdate(
        { id: existing.id, userId },
        {
          $set: {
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
          },
        },
        {
          new: true,
          projection:
            'id googleSub email displayName avatarUrl accountType domain label colorTag quotaLimitBytes quotaUsageBytes quotaUsageInDriveBytes quotaUsageInTrashBytes isUnlimitedQuota status lastSyncedAt',
        }
      ).lean();
    } else {
      const existingCount = await ConnectedAccountModel.countDocuments({ userId });
      const chosenColor = colorTag || ACCOUNT_COLORS[existingCount % ACCOUNT_COLORS.length];
      const id = await getNextSequence('connected_accounts');
      const created = await ConnectedAccountModel.create({
        id,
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
      });
      account = {
        id: created.id,
        googleSub: created.googleSub,
        email: created.email,
        displayName: created.displayName,
        avatarUrl: created.avatarUrl,
        accountType: created.accountType,
        domain: created.domain,
        label: created.label,
        colorTag: created.colorTag,
        quotaLimitBytes: created.quotaLimitBytes,
        quotaUsageBytes: created.quotaUsageBytes,
        quotaUsageInDriveBytes: created.quotaUsageInDriveBytes,
        quotaUsageInTrashBytes: created.quotaUsageInTrashBytes,
        isUnlimitedQuota: created.isUnlimitedQuota,
        status: created.status,
        lastSyncedAt: created.lastSyncedAt,
      };
    }

    if (!account) {
      res.status(500).json({ error: 'Failed to save connected account' });
      return;
    }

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
    await connectMongo();
    const accountId = parsePositiveIntParam(req.params.accountId);
    if (!accountId) {
      res.status(400).json({ error: 'Invalid account ID' });
      return;
    }

    const userId = req.dbUser!.id;
    const { label, colorTag } = req.body as z.infer<typeof updateAccountSchema>;

    const updated = await ConnectedAccountModel.findOneAndUpdate(
      { id: accountId, userId },
      {
        $set: {
          ...(label !== undefined ? { label } : {}),
          ...(colorTag !== undefined ? { colorTag } : {}),
        },
      },
      { new: true, projection: 'id email label colorTag' }
    ).lean();

    if (!updated) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    res.json({ account: updated });
  } catch (error) {
    console.error('Update account error:', error);
    res.status(500).json({ error: 'Failed to update account settings' });
  }
});

router.delete('/:accountId', requireRole(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const accountId = parsePositiveIntParam(req.params.accountId);
    if (!accountId) {
      res.status(400).json({ error: 'Invalid account ID' });
      return;
    }

    const userId = req.dbUser!.id;
    const deleted = await ConnectedAccountModel.findOneAndDelete({ id: accountId, userId })
      .select('id email')
      .lean();

    if (!deleted) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    await Promise.all([
      DriveFileModel.deleteMany({ accountId, userId }),
      SyncStateModel.deleteMany({ accountId, userId }),
      ActivityLogModel.updateMany({ accountId, userId }, { $set: { accountId: null } }),
    ]);

    await logActivity({
      userId,
      accountId: null,
      action: 'account.disconnected',
      targetType: 'account',
      targetId: String(accountId),
      targetName: deleted.email,
      ipAddress: req.ip,
    });

    res.json({ deleted: true, accountId });
  } catch (error) {
    console.error('Disconnect account error:', error);
    res.status(500).json({ error: 'Failed to disconnect account' });
  }
});

export default router;
