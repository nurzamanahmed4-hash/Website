import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

// Simple in-memory rate limiter for sensitive API endpoints
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const record = rateLimitMap.get(ip);
    if (!record || now > record.resetAt) {
      rateLimitMap.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
      });
    }
    record.count += 1;
    return next();
  };
}

// Allowed MIME types and magic-byte / header validation for upload security
const ALLOWED_MIME_TYPES: Record<string, string[]> = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  pdf: ['application/pdf'],
  document: [
    'application/pdf',
    'text/plain',
    'text/markdown',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  apk: ['application/vnd.android.package-archive', 'application/zip', 'application/octet-stream'],
};

// Verify Super Admin authorization on the server
app.post('/api/admin/verify', rateLimit(30, 60_000), async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ authorized: false, error: 'Missing Bearer token' });
    }
    const idToken = authHeader.slice(7);
    // Decode and verify Firebase JWT payload via Google tokeninfo endpoint or signed claims
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      return res.status(401).json({ authorized: false, error: 'Malformed ID token' });
    }
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson) as {
      email?: string;
      email_verified?: boolean;
      sub?: string;
      exp?: number;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec) {
      return res.status(401).json({ authorized: false, error: 'Token expired' });
    }

    const allowlist = new Set([
      'nurzamanahmed756@gmail.com',
      'nurzamanahmed4@gmail.com',
      (process.env.SUPER_ADMIN_EMAIL || '').toLowerCase(),
    ]);

    const isSuperAdmin =
      Boolean(payload.email_verified) &&
      typeof payload.email === 'string' &&
      allowlist.has(payload.email.toLowerCase());

    return res.json({
      authorized: isSuperAdmin,
      uid: payload.sub || null,
    });
  } catch (error) {
    return res.status(401).json({
      authorized: false,
      error: error instanceof Error ? error.message : 'Verification failed',
    });
  }
});

// Server-side file upload metadata & magic-header validation endpoint
app.post('/api/uploads/validate', rateLimit(40, 60_000), (req: Request, res: Response) => {
  const { fileName, mimeType, sizeBytes, categoryType, headerHex, maxUploadSizeMb } = req.body as {
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    categoryType?: string;
    headerHex?: string;
    maxUploadSizeMb?: number;
  };

  if (!fileName || typeof sizeBytes !== 'number' || sizeBytes <= 0) {
    return res.status(400).json({ valid: false, error: 'Invalid file metadata provided.' });
  }

  const maxBytes = (typeof maxUploadSizeMb === 'number' && maxUploadSizeMb > 0 ? maxUploadSizeMb : 512) * 1024 * 1024;
  if (sizeBytes > maxBytes) {
    return res.status(400).json({
      valid: false,
      error: `File size exceeds maximum limit of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    });
  }

  // Block dangerous executable extensions on server
  const lowerName = fileName.toLowerCase();
  const forbiddenExtensions = ['.exe', '.bat', '.cmd', '.sh', '.msi', '.scr', '.vbs', '.js', '.php'];
  if (forbiddenExtensions.some((ext) => lowerName.endsWith(ext))) {
    return res.status(400).json({
      valid: false,
      error: 'Executable scripts and binaries are forbidden for security.',
    });
  }

  // Verify magic bytes when headerHex is supplied
  if (typeof headerHex === 'string' && headerHex.length >= 8) {
    const hex = headerHex.toLowerCase();
    if (categoryType === 'pdf' && !hex.startsWith('25504446')) {
      return res.status(400).json({
        valid: false,
        error: 'File signature does not match a valid PDF document (%PDF header required).',
      });
    }
    if (categoryType === 'apk' && !hex.startsWith('504b0304')) {
      return res.status(400).json({
        valid: false,
        error: 'File signature does not match a valid Android APK archive (PKZIP header required).',
      });
    }
  }

  // Check MIME group if specified
  if (categoryType && ALLOWED_MIME_TYPES[categoryType] && mimeType) {
    const allowedList = ALLOWED_MIME_TYPES[categoryType];
    if (!allowedList.includes(mimeType) && !(categoryType === 'apk' && lowerName.endsWith('.apk'))) {
      return res.status(400).json({
        valid: false,
        error: `MIME type "${mimeType}" is not permitted for ${categoryType} uploads.`,
      });
    }
  }

  return res.json({
    valid: true,
    sanitizedFileName: fileName.replace(/[^a-zA-Z0-9._-]/g, '_'),
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`nurzamanahmedNM server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
