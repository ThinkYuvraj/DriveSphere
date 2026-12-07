import { db } from '../../db/index.ts';
import { activityLogs } from '../../db/schema.ts';

export interface AuditEntry {
  userId: number;
  accountId?: number | null;
  action: string;
  targetType: 'account' | 'file' | 'folder' | 'permission' | 'sync' | 'security';
  targetId?: string | null;
  targetName?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function logActivity(entry: AuditEntry): Promise<void> {
  try {
    await db.insert(activityLogs).values({
      userId: entry.userId,
      accountId: entry.accountId ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      targetName: entry.targetName ?? null,
      details: entry.details ?? {},
      ipAddress: entry.ipAddress ?? null,
    });
  } catch (error) {
    console.error('Audit log write failed:', error);
  }
}
