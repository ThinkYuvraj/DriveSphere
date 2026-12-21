import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { connectMongo } from '../db/index.ts';
import { UserModel, getNextSequence } from '../db/schema.ts';
import { validateBody } from '../middleware/validate.ts';
import { hashPassword, signSessionToken, verifyPassword } from '../services/crypto.ts';
import { logActivity } from '../services/auditLogger.ts';

const router = Router();

const authRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60_000;
const failedLoginMap = new Map<string, { count: number; lockedUntil: number }>();

const registerSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'ID / Email must be at least 3 characters')
    .max(120, 'ID / Email is too long'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  displayName: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'ID / Email is required').max(120),
  password: z.string().min(1, 'Password is required').max(128),
});

router.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res) => {
  try {
    await connectMongo();
    const { identifier, password, displayName } = req.body as z.infer<typeof registerSchema>;
    const normalizedId = identifier.toLowerCase();

    const existing = await UserModel.findOne({ email: normalizedId }).select('id').lean();
    if (existing) {
      res.status(409).json({ error: 'An account with this ID already exists' });
      return;
    }

    const id = await getNextSequence('users');
    const uid = `local_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const user = await UserModel.create({
      id,
      uid,
      email: normalizedId,
      displayName: displayName?.trim() || identifier,
      role: 'owner',
      passwordHash,
    });

    const token = signSessionToken({ userId: user.id, uid: user.uid, email: user.email });

    await logActivity({
      userId: user.id,
      action: 'auth.registered',
      targetType: 'security',
      targetName: user.email,
      ipAddress: req.ip,
    });

    res.status(201).json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        hasPasscode: true,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Failed to create account. Please check database connection.' });
  }
});

router.post('/login', authRateLimiter, validateBody(loginSchema), async (req, res) => {
  try {
    await connectMongo();
    const { identifier, password } = req.body as z.infer<typeof loginSchema>;
    const normalizedId = identifier.toLowerCase();
    const attemptKey = `${normalizedId}:${req.ip || 'unknown'}`;
    const attempt = failedLoginMap.get(attemptKey);

    if (attempt && attempt.lockedUntil > Date.now()) {
      const waitMinutes = Math.ceil((attempt.lockedUntil - Date.now()) / 60_000);
      res.status(429).json({
        error: `Account temporarily locked due to too many failed attempts. Try again in ${waitMinutes} minute(s).`,
      });
      return;
    }

    const user = await UserModel.findOne({ email: normalizedId }).lean();
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      const nextCount = (attempt && attempt.lockedUntil <= Date.now() ? 0 : attempt?.count || 0) + 1;
      failedLoginMap.set(attemptKey, {
        count: nextCount,
        lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_WINDOW_MS : 0,
      });
      res.status(401).json({ error: 'Invalid ID or password' });
      return;
    }

    failedLoginMap.delete(attemptKey);

    const token = signSessionToken({ userId: user.id, uid: user.uid, email: user.email });

    await logActivity({
      userId: user.id,
      action: 'auth.logged_in',
      targetType: 'security',
      targetName: user.email,
      ipAddress: req.ip,
    });

    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        hasPasscode: true,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please check database connection.' });
  }
});

export default router;
