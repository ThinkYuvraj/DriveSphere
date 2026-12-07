import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { driveFiles } from '../../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { parsePositiveIntParam, validateBody } from '../middleware/validate.ts';
import {
  createDrivePermission,
  deleteDrivePermission,
  DriveApiError,
  listDrivePermissions,
  updateDrivePermission,
} from '../services/driveClient.ts';
import { resolveValidAccessToken } from '../services/syncEngine.ts';
import { logActivity } from '../services/auditLogger.ts';

const router = Router();

const addPermissionSchema = z.object({
  role: z.enum(['reader', 'commenter', 'writer']),
  type: z.enum(['user', 'group', 'domain', 'anyone']),
  emailAddress: z.string().email().optional(),
  domain: z.string().min(3).optional(),
  sendNotificationEmail: z.boolean().optional(),
});

const updatePermissionSchema = z.object({
  role: z.enum(['reader', 'commenter', 'writer']),
});

async function getOwnedFile(fileId: number, userId: number) {
  const rows = await db
    .select()
    .from(driveFiles)
    .where(and(eq(driveFiles.id, fileId), eq(driveFiles.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

router.get('/:fileId/permissions', async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    if (!fileId) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userId = req.dbUser!.id;
    const file = await getOwnedFile(fileId, userId);
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const accessToken = await resolveValidAccessToken(file.accountId, userId);
    const permissions = await listDrivePermissions(accessToken, file.driveFileId);

    await db
      .update(driveFiles)
      .set({ permissionsSummary: permissions, shared: permissions.length > 1 })
      .where(eq(driveFiles.id, file.id));

    res.json({ permissions });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('List permissions error:', error);
    res.status(500).json({ error: 'Failed to load Drive permissions' });
  }
});

router.post('/:fileId/permissions', validateBody(addPermissionSchema), async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    if (!fileId) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userId = req.dbUser!.id;
    const file = await getOwnedFile(fileId, userId);
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const payload = req.body as z.infer<typeof addPermissionSchema>;
    if ((payload.type === 'user' || payload.type === 'group') && !payload.emailAddress) {
      res.status(400).json({ error: 'Email address is required for user or group sharing' });
      return;
    }

    const accessToken = await resolveValidAccessToken(file.accountId, userId);
    const created = await createDrivePermission(accessToken, file.driveFileId, payload);
    const permissions = await listDrivePermissions(accessToken, file.driveFileId);

    await db
      .update(driveFiles)
      .set({ permissionsSummary: permissions, shared: permissions.length > 1 })
      .where(eq(driveFiles.id, file.id));

    await logActivity({
      userId,
      accountId: file.accountId,
      action: 'permission.added',
      targetType: 'permission',
      targetId: created.id,
      targetName: file.name,
      details: { role: payload.role, type: payload.type, email: payload.emailAddress },
      ipAddress: req.ip,
    });

    res.status(201).json({ permission: created, permissions });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Create permission error:', error);
    res.status(500).json({ error: 'Failed to grant permission' });
  }
});

router.patch(
  '/:fileId/permissions/:permissionId',
  validateBody(updatePermissionSchema),
  async (req: AuthRequest, res) => {
    try {
      const fileId = parsePositiveIntParam(req.params.fileId);
      const permissionId = req.params.permissionId;
      if (!fileId || !permissionId) {
        res.status(400).json({ error: 'Invalid file or permission ID' });
        return;
      }
      const userId = req.dbUser!.id;
      const file = await getOwnedFile(fileId, userId);
      if (!file) {
        res.status(404).json({ error: 'File not found' });
        return;
      }

      const { role } = req.body as z.infer<typeof updatePermissionSchema>;
      const accessToken = await resolveValidAccessToken(file.accountId, userId);
      const updated = await updateDrivePermission(accessToken, file.driveFileId, permissionId, role);
      const permissions = await listDrivePermissions(accessToken, file.driveFileId);

      await db
        .update(driveFiles)
        .set({ permissionsSummary: permissions })
        .where(eq(driveFiles.id, file.id));

      await logActivity({
        userId,
        accountId: file.accountId,
        action: 'permission.updated',
        targetType: 'permission',
        targetId: permissionId,
        targetName: file.name,
        details: { role },
        ipAddress: req.ip,
      });

      res.json({ permission: updated, permissions });
    } catch (error) {
      if (error instanceof DriveApiError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      console.error('Update permission error:', error);
      res.status(500).json({ error: 'Failed to update permission' });
    }
  }
);

router.delete('/:fileId/permissions/:permissionId', async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    const permissionId = req.params.permissionId;
    if (!fileId || !permissionId) {
      res.status(400).json({ error: 'Invalid file or permission ID' });
      return;
    }
    const userId = req.dbUser!.id;
    const file = await getOwnedFile(fileId, userId);
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const accessToken = await resolveValidAccessToken(file.accountId, userId);
    await deleteDrivePermission(accessToken, file.driveFileId, permissionId);
    const permissions = await listDrivePermissions(accessToken, file.driveFileId);

    await db
      .update(driveFiles)
      .set({ permissionsSummary: permissions, shared: permissions.length > 1 })
      .where(eq(driveFiles.id, file.id));

    await logActivity({
      userId,
      accountId: file.accountId,
      action: 'permission.removed',
      targetType: 'permission',
      targetId: permissionId,
      targetName: file.name,
      ipAddress: req.ip,
    });

    res.json({ removed: true, permissions });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Delete permission error:', error);
    res.status(500).json({ error: 'Failed to revoke permission' });
  }
});

export default router;
