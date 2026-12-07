import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import { users } from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/server/middleware/auth.ts';
import {
  apiRateLimiter,
  corsMiddleware,
  csrfOriginGuard,
  securityHeaders,
} from './src/server/middleware/security.ts';
import { validateBody } from './src/server/middleware/validate.ts';
import { hashPassword, verifyPassword } from './src/server/services/crypto.ts';
import { logActivity } from './src/server/services/auditLogger.ts';
import accountsRouter from './src/server/routes/accounts.ts';
import filesRouter from './src/server/routes/files.ts';
import permissionsRouter from './src/server/routes/permissions.ts';
import syncRouter from './src/server/routes/sync.ts';
import analyticsRouter from './src/server/routes/analytics.ts';

dotenv.config();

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
    res.json({ ok: true, service: 'drivesphere', timestamp: new Date().toISOString() });
  });

  app.use('/api', apiRateLimiter);

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      const userRows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          role: users.role,
          passwordHash: users.passwordHash,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const u = userRows[0];
      res.json({
        user: {
          id: u.id,
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl,
          role: u.role,
          hasPasscode: Boolean(u.passwordHash),
          createdAt: u.createdAt,
        },
      });
    } catch (error) {
      console.error('Get /api/me error:', error);
      res.status(500).json({ error: 'Failed to load profile' });
    }
  });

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
        const existing = await db
          .select({ passwordHash: users.passwordHash })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);

        const existingHash = existing[0]?.passwordHash;
        if (existingHash && (!currentPasscode || !verifyPassword(currentPasscode, existingHash))) {
          res.status(403).json({ error: 'Current passcode is incorrect' });
          return;
        }

        const newHash = hashPassword(passcode);
        await db
          .update(users)
          .set({ passwordHash: newHash, updatedAt: new Date() })
          .where(eq(users.id, userId));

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
  app.use('/api/files', requireAuth, filesRouter);
  app.use('/api/files', requireAuth, permissionsRouter);
  app.use('/api/sync', requireAuth, syncRouter);
  app.use('/api/analytics', requireAuth, analyticsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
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

  app.listen(port, '0.0.0.0', () => {
    console.log(`DriveSphere server listening on port ${port}`);
  });
}

if (process.env.VITEST !== 'true' && !process.argv.some((arg) => arg.includes('--test'))) {
  startServer();
}
