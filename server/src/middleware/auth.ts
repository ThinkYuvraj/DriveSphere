import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { connectMongo } from '../db/index.ts';
import { UserModel, getNextSequence } from '../db/schema.ts';
import { verifySessionToken } from '../services/crypto.ts';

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
    await connectMongo();
    const email = decoded.email || decoded.phone_number || `${decoded.uid}@users.drivesphere.local`;
    const existing = await UserModel.findOne({ uid: decoded.uid }).lean();

    if (existing) {
      const updated = await UserModel.findOneAndUpdate(
        { uid: decoded.uid },
        {
          $set: {
            email,
            displayName: decoded.name || null,
            avatarUrl: decoded.picture || null,
          },
        },
        { new: true }
      ).lean();

      const u = updated ?? existing;
      return {
        id: u.id,
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        role: u.role,
      };
    }

    const id = await getNextSequence('users');
    const created = await UserModel.create({
      id,
      uid: decoded.uid,
      email,
      displayName: decoded.name || null,
      avatarUrl: decoded.picture || null,
      role: 'owner',
    });

    return {
      id: created.id,
      uid: created.uid,
      email: created.email,
      displayName: created.displayName,
      avatarUrl: created.avatarUrl,
      role: created.role,
    };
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
    await connectMongo();
    const localSession = verifySessionToken(idToken);
    if (localSession) {
      const user = await UserModel.findOne({ id: localSession.userId })
        .select('id uid email displayName avatarUrl role')
        .lean();

      if (!user) {
        res.status(401).json({ error: 'Invalid or expired authentication session' });
        return;
      }

      req.dbUser = {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        role: user.role,
      };
      next();
      return;
    }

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
