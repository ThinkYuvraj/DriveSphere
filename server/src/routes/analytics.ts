import { Router } from 'express';
import { connectMongo } from '../db/index.ts';
import { ActivityLogModel, ConnectedAccountModel, DriveFileModel } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  computeAccountQuotaMetrics,
  recommendUploadDestination,
} from '../services/storageRouter.ts';

const router = Router();

router.get('/storage', async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const userId = req.dbUser!.id;
    const [accounts, categoryBreakdown, totalFilesIndexed] = await Promise.all([
      ConnectedAccountModel.find({ userId })
        .select(
          'id email label accountType colorTag status isUnlimitedQuota quotaLimitBytes quotaUsageBytes quotaUsageInDriveBytes quotaUsageInTrashBytes'
        )
        .lean(),
      DriveFileModel.aggregate<{ _id: string; count: number; bytes: number }>([
        { $match: { userId, trashed: false } },
        {
          $group: {
            _id: '$fileCategory',
            count: { $sum: 1 },
            bytes: { $sum: '$sizeBytes' },
          },
        },
      ]),
      DriveFileModel.countDocuments({ userId, trashed: false }),
    ]);

    const quotaMetrics = computeAccountQuotaMetrics(accounts);

    res.json({
      ...quotaMetrics,
      totalFilesIndexed,
      categoryBreakdown: categoryBreakdown.map((item) => ({
        category: item._id,
        count: item.count,
        bytes: Number(item.bytes ?? 0),
      })),
    });
  } catch (error) {
    console.error('Storage analytics error:', error);
    res.status(500).json({ error: 'Failed to compute storage analytics' });
  }
});

router.get('/recommend-destination', async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const userId = req.dbUser!.id;
    const rawSize = Number(req.query.fileSizeBytes ?? 0);
    const fileSizeBytes = Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : 0;

    const accounts = await ConnectedAccountModel.find({ userId })
      .select(
        'id email label accountType colorTag status isUnlimitedQuota quotaLimitBytes quotaUsageBytes'
      )
      .lean();

    const recommendation = recommendUploadDestination(accounts, fileSizeBytes);
    res.json({ recommendation });
  } catch (error) {
    console.error('Recommend destination error:', error);
    res.status(500).json({ error: 'Failed to evaluate smart storage allocation' });
  }
});

router.get('/activity', async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const userId = req.dbUser!.id;
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 30));
    const logs = await ActivityLogModel.find({ userId })
      .select('id accountId action targetType targetId targetName details ipAddress createdAt')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json({ logs });
  } catch (error) {
    console.error('Activity log error:', error);
    res.status(500).json({ error: 'Failed to load activity logs' });
  }
});

export default router;
