import { Router } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { activityLogs, connectedAccounts, driveFiles } from '../../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  computeAccountQuotaMetrics,
  recommendUploadDestination,
} from '../services/storageRouter.ts';

const router = Router();

router.get('/storage', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [accounts, categoryBreakdown, fileCountRows] = await Promise.all([
      db
        .select({
          id: connectedAccounts.id,
          email: connectedAccounts.email,
          label: connectedAccounts.label,
          accountType: connectedAccounts.accountType,
          colorTag: connectedAccounts.colorTag,
          status: connectedAccounts.status,
          isUnlimitedQuota: connectedAccounts.isUnlimitedQuota,
          quotaLimitBytes: connectedAccounts.quotaLimitBytes,
          quotaUsageBytes: connectedAccounts.quotaUsageBytes,
          quotaUsageInDriveBytes: connectedAccounts.quotaUsageInDriveBytes,
          quotaUsageInTrashBytes: connectedAccounts.quotaUsageInTrashBytes,
        })
        .from(connectedAccounts)
        .where(eq(connectedAccounts.userId, userId)),
      db
        .select({
          category: driveFiles.fileCategory,
          count: sql<number>`count(*)::int`,
          bytes: sql<number>`coalesce(sum(${driveFiles.sizeBytes}), 0)::bigint`,
        })
        .from(driveFiles)
        .where(and(eq(driveFiles.userId, userId), eq(driveFiles.trashed, false)))
        .groupBy(driveFiles.fileCategory),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(driveFiles)
        .where(and(eq(driveFiles.userId, userId), eq(driveFiles.trashed, false))),
    ]);

    const quotaMetrics = computeAccountQuotaMetrics(accounts);

    res.json({
      ...quotaMetrics,
      totalFilesIndexed: fileCountRows[0]?.count ?? 0,
      categoryBreakdown: categoryBreakdown.map((item) => ({
        category: item.category,
        count: item.count,
        bytes: Number(item.bytes),
      })),
    });
  } catch (error) {
    console.error('Storage analytics error:', error);
    res.status(500).json({ error: 'Failed to compute storage analytics' });
  }
});

router.get('/recommend-destination', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rawSize = Number(req.query.fileSizeBytes ?? 0);
    const fileSizeBytes = Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : 0;

    const accounts = await db
      .select({
        id: connectedAccounts.id,
        email: connectedAccounts.email,
        label: connectedAccounts.label,
        accountType: connectedAccounts.accountType,
        colorTag: connectedAccounts.colorTag,
        status: connectedAccounts.status,
        isUnlimitedQuota: connectedAccounts.isUnlimitedQuota,
        quotaLimitBytes: connectedAccounts.quotaLimitBytes,
        quotaUsageBytes: connectedAccounts.quotaUsageBytes,
      })
      .from(connectedAccounts)
      .where(eq(connectedAccounts.userId, userId));

    const recommendation = recommendUploadDestination(accounts, fileSizeBytes);
    res.json({ recommendation });
  } catch (error) {
    console.error('Recommend destination error:', error);
    res.status(500).json({ error: 'Failed to evaluate smart storage allocation' });
  }
});

router.get('/activity', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 30));
    const logs = await db
      .select({
        id: activityLogs.id,
        accountId: activityLogs.accountId,
        action: activityLogs.action,
        targetType: activityLogs.targetType,
        targetId: activityLogs.targetId,
        targetName: activityLogs.targetName,
        details: activityLogs.details,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .where(eq(activityLogs.userId, userId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(limit);

    res.json({ logs });
  } catch (error) {
    console.error('Activity log error:', error);
    res.status(500).json({ error: 'Failed to load activity logs' });
  }
});

export default router;
