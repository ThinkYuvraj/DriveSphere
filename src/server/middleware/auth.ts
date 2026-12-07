import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

export async function upsertUserFromToken(decoded: DecodedIdToken): Promise<DbUser> {
  try {
    const email = decoded.email || `${decoded.uid}@users.drivesphere.local`;
    const result = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        displayName: decoded.name || null,
        avatarUrl: decoded.picture || null,
        role: 'owner',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: decoded.name || null,
          avatarUrl: decoded.picture || null,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        role: users.role,
      });

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to verify user workspace profile.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication token missing' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.firebaseUser = decoded;
    req.dbUser = await upsertUserFromToken(decoded);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired authentication session' });
  }
};

export const requireRole = (allowedRoles: Array<'owner' | 'admin' | 'member'>) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const role = (req.dbUser?.role || 'member') as 'owner' | 'admin' | 'member';
    if (!allowedRoles.includes(role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
};
