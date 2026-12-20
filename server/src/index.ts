import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { connectMongo, mongoose } from './db/index.ts';
import { ActivityLogModel, UserModel } from './db/schema.ts';
import { requireAuth, type AuthRequest } from './middleware/auth.ts';
import {
  apiRateLimiter,
  corsMiddleware,
  csrfOriginGuard,
  securityHeaders,
} from './middleware/security.ts';
import { validateBody } from './middleware/validate.ts';
import { hashPassword, verifyPassword } from './services/crypto.ts';
import { logActivity } from './services/auditLogger.ts';
import authRouter from './routes/auth.ts';
import accountsRouter from './routes/accounts.ts';
import filesRouter, { streamDriveFileHandler } from './routes/files.ts';
import permissionsRouter from './routes/permissions.ts';
import syncRouter from './routes/sync.ts';
import analyticsRouter from './routes/analytics.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use('/api', corsMiddleware);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use('/api', csrfOriginGuard);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'drivesphere',
      db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRateLimiter);

  app.use('/api/auth', authRouter);

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      const u = await UserModel.findOne({ id: userId })
        .select('id uid email displayName avatarUrl role passwordHash preferences createdAt')
        .lean();

      if (!u) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const clientIp =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
          : null) ||
        req.ip ||
        null;

      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);
      const recentSession = await ActivityLogModel.findOne({
        userId,
        action: { $in: ['auth.session', 'auth.logged_in', 'auth.registered'] },
        ipAddress: clientIp,
        createdAt: { $gte: thirtyMinsAgo },
      })
        .select('id')
        .lean();

      if (!recentSession) {
        await logActivity({
          userId,
          action: 'auth.session',
          targetType: 'security',
          targetName: u.email,
          ipAddress: clientIp,
        });
      }

      res.json({
        user: {
          id: u.id,
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl,
          role: u.role,
          hasPasscode: Boolean(u.passwordHash),
          preferences: u.preferences ?? {
            theme: 'light',
            defaultView: 'list',
            pageSize: 25,
            inactivityMinutes: 15,
          },
          createdAt: u.createdAt,
        },
      });
    } catch (error) {
      console.error('Get /api/me error:', error);
      res.status(500).json({ error: 'Failed to load profile' });
    }
  });

  const preferencesSchema = z.object({
    theme: z.enum(['light', 'dark', 'high-contrast', 'system']).optional(),
    defaultView: z.enum(['list', 'grid']).optional(),
    pageSize: z.number().int().min(10).max(100).optional(),
    inactivityMinutes: z.number().int().min(0).max(240).optional(),
  });

  app.patch(
    '/api/me/preferences',
    requireAuth,
    validateBody(preferencesSchema),
    async (req: AuthRequest, res) => {
      try {
        const userId = req.dbUser!.id;
        const body = req.body as z.infer<typeof preferencesSchema>;
        const updates: Record<string, unknown> = {};
        if (body.theme !== undefined) updates['preferences.theme'] = body.theme;
        if (body.defaultView !== undefined) updates['preferences.defaultView'] = body.defaultView;
        if (body.pageSize !== undefined) updates['preferences.pageSize'] = body.pageSize;
        if (body.inactivityMinutes !== undefined) {
          updates['preferences.inactivityMinutes'] = body.inactivityMinutes;
        }

        const updated = await UserModel.findOneAndUpdate(
          { id: userId },
          { $set: updates },
          { returnDocument: 'after', projection: 'preferences' }
        ).lean();

        res.json({ preferences: updated?.preferences });
      } catch (error) {
        console.error('Update preferences error:', error);
        res.status(500).json({ error: 'Failed to save preferences' });
      }
    }
  );

  const passcodeSchema = z.object({
    passcode: z.string().min(6, 'Passcode must be at least 6 characters').max(64),
    currentPasscode: z.string().optional(),
  });

  app.post(
    '/api/security/passcode',
    requireAuth,
    validateBody(passcodeSchema),
    async (req: AuthRequest, res) => {
      try {
        const userId = req.dbUser!.id;
        const { passcode, currentPasscode } = req.body as z.infer<typeof passcodeSchema>;
        const existing = await UserModel.findOne({ id: userId }).select('passwordHash').lean();

        const existingHash = existing?.passwordHash;
        if (existingHash && (!currentPasscode || !verifyPassword(currentPasscode, existingHash))) {
          res.status(403).json({ error: 'Current passcode is incorrect' });
          return;
        }

        const newHash = hashPassword(passcode);
        await UserModel.updateOne({ id: userId }, { $set: { passwordHash: newHash } });

        await logActivity({
          userId,
          action: 'security.passcode_updated',
          targetType: 'security',
          targetName: req.dbUser!.email,
          ipAddress: req.ip,
        });

        res.json({ updated: true });
      } catch (error) {
        console.error('Passcode update error:', error);
        res.status(500).json({ error: 'Failed to update workspace passcode' });
      }
    }
  );

  app.use('/api/accounts', requireAuth, accountsRouter);
  app.get('/api/files/:fileId/stream', streamDriveFileHandler);
  app.use('/api/files', requireAuth, filesRouter);
  app.use('/api/files', requireAuth, permissionsRouter);
  app.use('/api/sync', requireAuth, syncRouter);
  app.use('/api/analytics', requireAuth, analyticsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'File exceeds the 45 MB upload limit' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, '../../client/dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-store');
            }
          },
        })
      );
      app.use('/assets', (_req, res) => {
        res.status(404).end();
      });
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`DriveSphere API server listening on port ${port}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    const forceExit = setTimeout(() => {
      console.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(async () => {
      await mongoose.disconnect().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  connectMongo()
    .then(() => console.log('Connected to MongoDB'))
    .catch((err) => {
      console.error(
        'Initial MongoDB connection failed (check Atlas IP whitelist in Network Access):',
        err instanceof Error ? err.message : err
      );
    });
}

if (process.env.VITEST !== 'true' && !process.argv.some((arg) => arg.includes('--test'))) {
  startServer();
}
