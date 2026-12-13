import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { connectMongo } from '../db/index.ts';
import { UserModel, getNextSequence } from '../db/schema.ts';
import { validateBody } from '../middleware/validate.ts';
import { hashPassword, signSessionToken, verifyPassword } from '../services/crypto.ts';
import { logActivity } from '../services/auditLogger.ts';

const router = Router();

const registerSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'ID / Email must be at least 3 characters')
    .max(120, 'ID / Email is too long'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password is too long'),
  displayName: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'ID / Email is required').max(120),
  password: z.string().min(1, 'Password is required').max(128),
});

router.post('/register', validateBody(registerSchema), async (req, res) => {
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

router.post('/login', validateBody(loginSchema), async (req, res) => {
  try {
    await connectMongo();
    const { identifier, password } = req.body as z.infer<typeof loginSchema>;
    const normalizedId = identifier.toLowerCase();

    const user = await UserModel.findOne({ email: normalizedId }).lean();
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid ID or password' });
      return;
    }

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
