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
    try {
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
    } catch (createErr: unknown) {
      const mongoErr = createErr as { code?: number };
      if (mongoErr?.code === 11000) {
        const raced = await UserModel.findOne({ uid: decoded.uid }).lean();
        if (raced) {
          return {
            id: raced.id,
            uid: raced.uid,
            email: raced.email,
            displayName: raced.displayName,
            avatarUrl: raced.avatarUrl,
            role: raced.role,
          };
        }
      }
      throw createErr;
    }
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

    let decoded: DecodedIdToken;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch (tokenError) {
      console.error('Auth verification error:', tokenError);
      res.status(401).json({ error: 'Invalid or expired authentication session' });
      return;
    }

    req.firebaseUser = decoded;
    try {
      req.dbUser = await upsertUserFromToken(decoded);
    } catch (dbError) {
      console.error('Auth DB lookup error:', dbError);
      res.status(503).json({
        error:
          'Database connection unavailable. Check MongoDB Atlas Network Access IP whitelist and ensure Cluster0 is active.',
      });
      return;
    }
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(503).json({
      error:
        'Database connection unavailable. Check MongoDB Atlas Network Access IP whitelist and ensure Cluster0 is active.',
    });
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
