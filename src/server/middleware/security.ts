import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

function parseAllowedOrigins(): string[] {
  const origins: string[] = [];
  if (process.env.APP_URL) origins.push(process.env.APP_URL.replace(/\/+$/, ''));
  if (process.env.CORS_ORIGIN) {
    for (const item of process.env.CORS_ORIGIN.split(',')) {
      const trimmed = item.trim().replace(/\/+$/, '');
      if (trimmed) origins.push(trimmed);
    }
  }
  return origins;
}

export function isSameRequestOrigin(origin: string | undefined, req: Request): boolean {
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = req.headers['x-forwarded-host'];
    const rawHost =
      (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
    if (!rawHost) return false;
    const requestHost = rawHost.split(',')[0].trim().toLowerCase();
    return parsedOrigin.host.toLowerCase() === requestHost;
  } catch {
    return false;
  }
}

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.replace(/\/+$/, '');
  const explicit = parseAllowedOrigins();
  if (explicit.includes(normalized)) return true;
  try {
    const parsed = new URL(normalized);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.run.app') || parsed.hostname.endsWith('.ai.studio'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export const securityHeaders = helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  frameguard: false,
});

export const corsMiddleware = cors((req, callback) => {
  const origin = req.headers.origin;
  const allowed =
    !origin || isSameRequestOrigin(origin, req as Request) || isOriginAllowed(origin);
  callback(null, {
    origin: allowed,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });
});

export const csrfOriginGuard = (req: Request, res: Response, next: NextFunction): void => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (origin && !isSameRequestOrigin(origin, req) && !isOriginAllowed(origin)) {
    res.status(403).json({ error: 'Blocked cross-origin mutation request' });
    return;
  }
  next();
};

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

export const syncUploadRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit reached for Drive sync/upload operations.' },
});
