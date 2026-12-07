import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { connectedAccounts, syncStates } from '../../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { syncUploadRateLimiter } from '../middleware/security.ts';
import { parsePositiveIntParam } from '../middleware/validate.ts';
import { DriveApiError } from '../services/driveClient.ts';
import { syncAccountDrive } from '../services/syncEngine.ts';

const router = Router();

router.get('/status', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const states = await db
      .select()
      .from(syncStates)
      .where(eq(syncStates.userId, userId));
    res.json({ syncStates: states });
  } catch (error) {
    console.error('Sync status error:', error);
    res.status(500).json({ error: 'Failed to load sync status' });
  }
});

router.post('/all', syncUploadRateLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const forceFull = req.query.full === 'true';
    const accounts = await db
      .select({ id: connectedAccounts.id, email: connectedAccounts.email })
      .from(connectedAccounts)
      .where(eq(connectedAccounts.userId, userId));

    const results: Array<{
      accountId: number;
      email: string;
      ok: boolean;
      mode?: string;
      filesProcessed?: number;
      error?: string;
    }> = [];

    for (const account of accounts) {
      try {
        const result = await syncAccountDrive(userId, account.id, forceFull);
        results.push({
          accountId: account.id,
          email: account.email,
          ok: true,
          mode: result.mode,
          filesProcessed: result.filesProcessed,
        });
      } catch (err) {
        results.push({
          accountId: account.id,
          email: account.email,
          ok: false,
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    res.json({ results });
  } catch (error) {
    console.error('Sync all error:', error);
    res.status(500).json({ error: 'Failed to run multi-account sync' });
  }
});

router.post('/:accountId', syncUploadRateLimiter, async (req: AuthRequest, res) => {
  try {
    const accountId = parsePositiveIntParam(req.params.accountId);
    if (!accountId) {
      res.status(400).json({ error: 'Invalid account ID' });
      return;
    }
    const forceFull = req.query.full === 'true';
    const userId = req.dbUser!.id;

    const result = await syncAccountDrive(userId, accountId, forceFull);
    res.json({ sync: result });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Account sync error:', error);
    res.status(500).json({ error: 'Failed to sync Google Drive account' });
  }
});

export default router;
