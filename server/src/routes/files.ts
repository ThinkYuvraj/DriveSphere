import { Readable } from 'node:stream';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { connectMongo } from '../db/index.ts';
import { ConnectedAccountModel, DriveFileModel } from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { syncUploadRateLimiter } from '../middleware/security.ts';
import { parsePositiveIntParam, validateBody } from '../middleware/validate.ts';
import { decryptToken, encryptToken } from '../services/crypto.ts';
import {
  copyDriveFileSameAccount,
  createDriveFolder,
  deleteDriveFilePermanent,
  downloadDriveFileBuffer,
  DriveApiError,
  listDriveFilesPage,
  updateDriveFileMetadata,
  uploadDriveFileMultipart,
} from '../services/driveClient.ts';
import {
  refreshAccountQuota,
  resolveValidAccessToken,
  upsertDriveFileRecord,
  upsertDriveFilesBatch,
} from '../services/syncEngine.ts';
import { logActivity } from '../services/auditLogger.ts';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 45 * 1024 * 1024 },
});

const createFolderSchema = z.object({
  accountId: z.number().int().positive(),
  name: z.string().trim().min(1).max(200),
  parentDriveId: z.string().trim().min(1).optional(),
});

const updateFileSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  starred: z.boolean().optional(),
  addParentId: z.string().trim().min(1).optional(),
  removeParentId: z.string().trim().min(1).optional(),
  folderColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
});

const copyFileSchema = z.object({
  targetAccountId: z.number().int().positive().optional(),
  targetParentDriveId: z.string().trim().min(1).optional(),
  newName: z.string().trim().min(1).max(255).optional(),
});

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function getOwnedFileWithAccount(fileId: number, userId: number) {
  await connectMongo();
  const file = await DriveFileModel.findOne({ id: fileId, userId }).lean();
  if (!file) return null;

  const account = await ConnectedAccountModel.findOne({ id: file.accountId, userId })
    .select(
      'id email label colorTag quotaLimitBytes quotaUsageBytes isUnlimitedQuota status'
    )
    .lean();

  if (!account) return null;
  return { file, account };
}

router.get('/', async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const userId = req.dbUser!.id;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const accountIdParam =
      typeof req.query.accountId === 'string' && req.query.accountId !== 'all'
        ? parsePositiveIntParam(req.query.accountId)
        : null;
    const category =
      typeof req.query.category === 'string' && req.query.category !== 'all'
        ? req.query.category
        : null;
    const parentId =
      typeof req.query.parentId === 'string' && req.query.parentId.trim()
        ? req.query.parentId.trim()
        : null;
    const starredOnly = req.query.starred === 'true';
    const sharedOnly = req.query.shared === 'true';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'modified';
    const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 30));
    const offset = (page - 1) * limit;

    const filter: Record<string, unknown> = { userId, trashed: false };
    if (accountIdParam) filter.accountId = accountIdParam;
    if (category) filter.fileCategory = category;
    if (parentId && !q) filter.parentDriveId = parentId;
    if (starredOnly) filter.starred = true;
    if (sharedOnly) filter.shared = true;
    if (q) filter.name = { $regex: escapeRegex(q), $options: 'i' };

    const sortField =
      sortBy === 'name' ? 'name' : sortBy === 'size' ? 'sizeBytes' : 'driveModifiedTime';

    const sortStage: Record<string, 1 | -1> =
      sortBy === 'modified'
        ? { [sortField]: sortDir, id: sortDir }
        : { isFolder: -1, [sortField]: sortDir };

    let [rawFiles, total, userAccounts] = await Promise.all([
      DriveFileModel.aggregate([
        { $match: filter },
        {
          $addFields: {
            isFolder: { $cond: [{ $eq: ['$fileCategory', 'folder'] }, 1, 0] },
          },
        },
        { $sort: sortStage },
        { $skip: offset },
        { $limit: limit },
        {
          $project: {
            _id: 0,
            isFolder: 0,
          },
        },
      ]),
      DriveFileModel.countDocuments(filter),
      ConnectedAccountModel.find({ userId })
        .select('id email label colorTag accountType')
        .lean(),
    ]);

    if (parentId && total === 0 && !q && !category && !starredOnly && !sharedOnly) {
      try {
        let targetAccountId = accountIdParam;
        if (!targetAccountId) {
          const parentDoc = await DriveFileModel.findOne({ userId, driveFileId: parentId })
            .select('accountId')
            .lean();
          targetAccountId = parentDoc?.accountId ?? null;
        }
        const targetAcc = targetAccountId
          ? userAccounts.find((a) => a.id === targetAccountId)
          : null;
        if (targetAccountId && targetAcc) {
          const accessToken = await resolveValidAccessToken(targetAccountId, userId);
          const safeParent = parentId.replace(/'/g, "\\'");
          const livePage = await listDriveFilesPage(
            accessToken,
            undefined,
            200,
            `'${safeParent}' in parents and trashed = false`
          );
          if (livePage.files.length > 0) {
            await upsertDriveFilesBatch(userId, targetAccountId, targetAcc.email, livePage.files);
            [rawFiles, total] = await Promise.all([
              DriveFileModel.aggregate([
                { $match: filter },
                {
                  $addFields: {
                    isFolder: { $cond: [{ $eq: ['$fileCategory', 'folder'] }, 1, 0] },
                  },
                },
                { $sort: { isFolder: -1, [sortField]: sortDir } },
                { $skip: offset },
                { $limit: limit },
                {
                  $project: {
                    _id: 0,
                    isFolder: 0,
                  },
                },
              ]),
              DriveFileModel.countDocuments(filter),
            ]);
          }
        }
      } catch {
        // Ignore live fetch failures (e.g. expired token) and return cached results
      }
    }

    const accountMap = new Map(userAccounts.map((acc) => [acc.id, acc]));
    const items = rawFiles
      .filter((f) => accountMap.has(f.accountId))
      .map((f) => {
        const acc = accountMap.get(f.accountId)!;
        return {
          id: f.id,
          accountId: f.accountId,
          driveFileId: f.driveFileId,
          name: f.name,
          mimeType: f.mimeType,
          fileCategory: f.fileCategory,
          sizeBytes: f.sizeBytes,
          parentDriveId: f.parentDriveId,
          starred: f.starred,
          trashed: f.trashed,
          shared: f.shared,
          webViewLink: f.webViewLink,
          webContentLink: f.webContentLink,
          iconLink: f.iconLink,
          thumbnailLink: f.thumbnailLink,
          ownerEmail: f.ownerEmail,
          permissionsSummary: f.permissionsSummary,
          driveCreatedTime: f.driveCreatedTime,
          driveModifiedTime: f.driveModifiedTime,
          accountEmail: acc.email,
          accountLabel: acc.label,
          accountColor: acc.colorTag,
          accountType: acc.accountType,
        };
      });

    res.json({
      files: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('List files error:', error);
    res.status(500).json({ error: 'Failed to search files' });
  }
});

router.post('/folder', validateBody(createFolderSchema), async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const userId = req.dbUser!.id;
    const { accountId, name, parentDriveId } = req.body as z.infer<typeof createFolderSchema>;

    const account = await ConnectedAccountModel.findOne({ id: accountId, userId }).lean();
    if (!account) {
      res.status(404).json({ error: 'Target Google account not found' });
      return;
    }

    const accessToken = await resolveValidAccessToken(accountId, userId);
    const created = await createDriveFolder(accessToken, name, parentDriveId);
    await upsertDriveFileRecord(userId, accountId, account.email, created);

    await logActivity({
      userId,
      accountId,
      action: 'folder.created',
      targetType: 'folder',
      targetId: created.id,
      targetName: created.name,
      ipAddress: req.ip,
    });

    res.status(201).json({ folder: created });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Create folder error:', error);
    res.status(500).json({ error: 'Failed to create folder' });
  }
});

router.post('/upload', syncUploadRateLimiter, upload.single('file'), async (req: AuthRequest, res) => {
  try {
    await connectMongo();
    const userId = req.dbUser!.id;
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'File payload is required' });
      return;
    }

    const accountId = parsePositiveIntParam(req.body.accountId);
    if (!accountId) {
      res.status(400).json({ error: 'Valid target accountId is required' });
      return;
    }

    const parentDriveId =
      typeof req.body.parentDriveId === 'string' && req.body.parentDriveId.trim()
        ? req.body.parentDriveId.trim()
        : undefined;

    const account = await ConnectedAccountModel.findOne({ id: accountId, userId }).lean();
    if (!account) {
      res.status(404).json({ error: 'Target Google account not found' });
      return;
    }

    if (!account.isUnlimitedQuota) {
      const remaining = Math.max(0, account.quotaLimitBytes - account.quotaUsageBytes);
      if (remaining < file.size) {
        res.status(400).json({
          error: `Insufficient quota in ${account.email}. Choose an account with more available storage.`,
        });
        return;
      }
    }

    const accessToken = await resolveValidAccessToken(accountId, userId);
    const uploaded = await uploadDriveFileMultipart(
      accessToken,
      file.buffer,
      file.originalname,
      file.mimetype,
      parentDriveId
    );

    await upsertDriveFileRecord(userId, accountId, account.email, uploaded);
    await refreshAccountQuota(accountId, accessToken);

    await logActivity({
      userId,
      accountId,
      action: 'file.uploaded',
      targetType: 'file',
      targetId: uploaded.id,
      targetName: uploaded.name,
      details: { sizeBytes: file.size, mimeType: file.mimetype },
      ipAddress: req.ip,
    });

    res.status(201).json({ file: uploaded });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Failed to upload file to Google Drive' });
  }
});

router.get('/:fileId/download', async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    if (!fileId) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userId = req.dbUser!.id;
    const record = await getOwnedFileWithAccount(fileId, userId);
    if (!record) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    if (record.file.fileCategory === 'folder') {
      res.status(400).json({ error: 'Folders cannot be downloaded directly' });
      return;
    }

    const accessToken = await resolveValidAccessToken(record.account.id, userId);
    const downloaded = await downloadDriveFileBuffer(
      accessToken,
      record.file.driveFileId,
      record.file.mimeType
    );

    const safeName = record.file.name.replace(/["\r\n\\]/g, '_') + downloaded.extension;
    res.setHeader('Content-Type', downloaded.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(downloaded.buffer);
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Download error:', error);
    res.status(500).json({ error: 'Failed to download file from Google Drive' });
  }
});

const CODE_AND_TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.less',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.json',
  '.jsonc',
  '.xml',
  '.svg',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.env',
  '.py',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.cs',
  '.go',
  '.rs',
  '.rb',
  '.php',
  '.sql',
  '.sh',
  '.bash',
  '.zsh',
  '.ps1',
  '.csv',
  '.tsv',
  '.log',
]);

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export async function streamDriveFileHandler(req: Request, res: Response): Promise<void> {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    const st = typeof req.query.st === 'string' ? req.query.st : '';
    if (!fileId || !st) {
      res.status(401).json({ error: 'Stream token missing' });
      return;
    }

    const decrypted = decryptToken(st);
    if (!decrypted) {
      res.status(401).json({ error: 'Invalid stream token' });
      return;
    }

    let payload: { fileId?: number; userId?: number; exp?: number };
    try {
      payload = JSON.parse(decrypted) as { fileId?: number; userId?: number; exp?: number };
    } catch {
      res.status(401).json({ error: 'Invalid stream payload' });
      return;
    }

    if (
      payload.fileId !== fileId ||
      !payload.userId ||
      !payload.exp ||
      payload.exp < Date.now()
    ) {
      res.status(401).json({ error: 'Stream token expired' });
      return;
    }

    const record = await getOwnedFileWithAccount(fileId, payload.userId);
    if (!record) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const accessToken = await resolveValidAccessToken(record.account.id, payload.userId);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    };
    if (typeof req.headers.range === 'string') {
      headers.Range = req.headers.range;
    }

    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        record.file.driveFileId
      )}?alt=media&supportsAllDrives=true`,
      { headers }
    );

    if (!driveRes.ok && driveRes.status !== 206) {
      res.status(driveRes.status).json({ error: `Drive stream failed (${driveRes.status})` });
      return;
    }

    res.status(driveRes.status);
    res.setHeader(
      'Content-Type',
      driveRes.headers.get('content-type') || record.file.mimeType || 'application/octet-stream'
    );
    const contentLength = driveRes.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = driveRes.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');

    if (!driveRes.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(
      driveRes.body as unknown as import('node:stream/web').ReadableStream
    );
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Stream error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to stream file from Google Drive' });
    }
  }
}

router.get('/:fileId/preview', async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    if (!fileId) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userId = req.dbUser!.id;
    const record = await getOwnedFileWithAccount(fileId, userId);
    if (!record) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const mime = record.file.mimeType.toLowerCase();
    const ext = getFileExtension(record.file.name);

    if (mime.startsWith('video/') || mime.startsWith('audio/')) {
      const streamToken = encryptToken(
        JSON.stringify({ fileId, userId, exp: Date.now() + 15 * 60_000 })
      );
      res.json({
        previewType: 'media',
        mediaKind: mime.startsWith('video/') ? 'video' : 'audio',
        mimeType: record.file.mimeType,
        streamUrl: `/api/files/${fileId}/stream?st=${encodeURIComponent(streamToken)}`,
        file: record.file,
        account: record.account,
      });
      return;
    }

    if ((mime.startsWith('image/') || mime === 'application/pdf') && record.file.sizeBytes > 8 * 1024 * 1024) {
      const streamToken = encryptToken(
        JSON.stringify({ fileId, userId, exp: Date.now() + 15 * 60_000 })
      );
      res.json({
        previewType: 'media',
        mediaKind: mime.startsWith('image/') ? 'image' : 'pdf',
        mimeType: record.file.mimeType,
        streamUrl: `/api/files/${fileId}/stream?st=${encodeURIComponent(streamToken)}`,
        file: record.file,
        account: record.account,
      });
      return;
    }

    const isTextOrCode =
      mime.startsWith('text/') ||
      mime === 'application/json' ||
      mime === 'application/javascript' ||
      mime === 'application/typescript' ||
      mime === 'application/xml' ||
      mime === 'application/x-sh' ||
      mime === 'application/sql' ||
      CODE_AND_TEXT_EXTENSIONS.has(ext);

    const isWorkspaceSpreadsheet = mime === 'application/vnd.google-apps.spreadsheet';
    const isWorkspacePresentation = mime === 'application/vnd.google-apps.presentation';
    const isWorkspacePreviewable =
      mime === 'application/vnd.google-apps.document' ||
      mime === 'application/vnd.google-apps.drawing' ||
      isWorkspaceSpreadsheet ||
      isWorkspacePresentation;

    const isDocx =
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      ext === '.docx';
    const isExcel =
      mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mime === 'application/vnd.ms-excel' ||
      ext === '.xlsx' ||
      ext === '.xls';
    const isPptx =
      mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
      ext === '.pptx';

    const isPreviewableBinary =
      mime.startsWith('image/') ||
      mime === 'application/pdf' ||
      isTextOrCode ||
      isWorkspacePreviewable ||
      isDocx ||
      isExcel ||
      isPptx;

    if (!isPreviewableBinary || record.file.sizeBytes > 20 * 1024 * 1024) {
      res.json({
        previewType: 'metadata',
        file: record.file,
        account: record.account,
      });
      return;
    }

    const accessToken = await resolveValidAccessToken(record.account.id, userId);
    const exportOverride = isWorkspaceSpreadsheet
      ? 'text/csv'
      : isWorkspacePresentation
      ? 'application/pdf'
      : undefined;
    const downloaded = await downloadDriveFileBuffer(
      accessToken,
      record.file.driveFileId,
      record.file.mimeType,
      exportOverride
    );

    if (isDocx) {
      const result = await mammoth.convertToHtml({ buffer: downloaded.buffer });
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,-apple-system,sans-serif;line-height:1.6;padding:24px;color:#1e293b;max-width:800px;margin:0 auto;}img{max-width:100%;height:auto;}table{border-collapse:collapse;width:100%;margin:12px 0;}th,td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left;}</style></head><body>${result.value}</body></html>`;
      res.json({
        previewType: 'text',
        mimeType: 'text/html',
        extension: '.html',
        textContent: html.slice(0, 200_000),
        file: record.file,
        account: record.account,
      });
      return;
    }

    if (isExcel) {
      const workbook = XLSX.read(downloaded.buffer, { type: 'buffer' });
      const firstSheet = workbook.SheetNames[0];
      const csv = firstSheet ? XLSX.utils.sheet_to_csv(workbook.Sheets[firstSheet]) : '';
      res.json({
        previewType: 'text',
        mimeType: 'text/csv',
        extension: '.csv',
        textContent: csv.slice(0, 200_000),
        file: record.file,
        account: record.account,
      });
      return;
    }

    if (isPptx) {
      let slidesHtml = '';
      try {
        const zip = await JSZip.loadAsync(downloaded.buffer);
        const slideFiles = Object.keys(zip.files)
          .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
          .sort((a, b) => {
            const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
            const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
            return numA - numB;
          });

        if (slideFiles.length === 0) {
          slidesHtml = '<p style="color:#64748b;">No slides found in this presentation.</p>';
        } else {
          const cards = await Promise.all(
            slideFiles.map(async (fileName, idx) => {
              const xml = await zip.files[fileName].async('text');
              const texts = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
                .map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim())
                .filter(Boolean);
              const body = texts.length
                ? texts.map((t) => `<p style="margin:4px 0;">${t}</p>`).join('')
                : '<p style="color:#94a3b8;font-style:italic;">(Empty slide or image-only slide)</p>';
              return `<div style="border:1px solid #cbd5e1;border-radius:10px;padding:16px 20px;margin-bottom:16px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,0.04);"><div style="font-size:11px;font-weight:600;color:#64748b;margin-bottom:8px;text-transform:uppercase;">Slide ${idx + 1}</div>${body}</div>`;
            })
          );
          slidesHtml = cards.join('');
        }
      } catch {
        slidesHtml = '<p style="color:#64748b;">Unable to parse this presentation (it may be an Office temporary lock file like <code>~$...</code> or corrupted).</p>';
      }

      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,-apple-system,sans-serif;line-height:1.5;padding:20px;color:#1e293b;background:#f8fafc;max-width:820px;margin:0 auto;}</style></head><body>${slidesHtml}</body></html>`;
      res.json({
        previewType: 'text',
        mimeType: 'text/html',
        extension: '.html',
        textContent: html.slice(0, 200_000),
        file: record.file,
        account: record.account,
      });
      return;
    }

    if ((isTextOrCode && mime !== 'image/svg+xml') || isWorkspaceSpreadsheet) {
      res.json({
        previewType: 'text',
        mimeType: isWorkspaceSpreadsheet ? 'text/csv' : record.file.mimeType,
        extension: isWorkspaceSpreadsheet ? '.csv' : ext,
        textContent: downloaded.buffer.toString('utf8').slice(0, 200_000),
        file: record.file,
        account: record.account,
      });
      return;
    }

    res.json({
      previewType: 'dataUrl',
      mimeType: downloaded.contentType,
      dataUrl: `data:${downloaded.contentType};base64,${downloaded.buffer.toString('base64')}`,
      file: record.file,
      account: record.account,
    });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Preview error:', error);
    res.status(500).json({ error: 'Failed to generate file preview' });
  }
});

router.patch('/:fileId', validateBody(updateFileSchema), async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    if (!fileId) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userId = req.dbUser!.id;
    const record = await getOwnedFileWithAccount(fileId, userId);
    if (!record) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const body = req.body as z.infer<typeof updateFileSchema>;
    const hasDriveChanges =
      body.name !== undefined ||
      body.starred !== undefined ||
      body.addParentId !== undefined ||
      body.removeParentId !== undefined;

    if (!hasDriveChanges && body.folderColor !== undefined) {
      await DriveFileModel.updateOne(
        { id: fileId, userId },
        { $set: { folderColor: body.folderColor } }
      );
      res.json({ file: { ...record.file, folderColor: body.folderColor } });
      return;
    }

    const accessToken = await resolveValidAccessToken(record.account.id, userId);

    const updatedDrive = await updateDriveFileMetadata(accessToken, record.file.driveFileId, {
      name: body.name,
      starred: body.starred,
      addParents: body.addParentId,
      removeParents: body.removeParentId,
    });

    await upsertDriveFileRecord(userId, record.account.id, record.account.email, updatedDrive);
    if (body.folderColor !== undefined) {
      await DriveFileModel.updateOne(
        { id: fileId, userId },
        { $set: { folderColor: body.folderColor } }
      );
    }

    const action =
      body.starred !== undefined
        ? 'file.starred'
        : body.addParentId
        ? 'file.moved'
        : 'file.renamed';

    await logActivity({
      userId,
      accountId: record.account.id,
      action,
      targetType: record.file.fileCategory === 'folder' ? 'folder' : 'file',
      targetId: updatedDrive.id,
      targetName: updatedDrive.name,
      details: body,
      ipAddress: req.ip,
    });

    res.json({ file: updatedDrive });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Update file error:', error);
    res.status(500).json({ error: 'Failed to update file' });
  }
});

router.post(
  '/:fileId/copy',
  syncUploadRateLimiter,
  validateBody(copyFileSchema),
  async (req: AuthRequest, res) => {
    try {
      const fileId = parsePositiveIntParam(req.params.fileId);
      if (!fileId) {
        res.status(400).json({ error: 'Invalid file ID' });
        return;
      }
      const userId = req.dbUser!.id;
      const record = await getOwnedFileWithAccount(fileId, userId);
      if (!record) {
        res.status(404).json({ error: 'File not found' });
        return;
      }

      const { targetAccountId, targetParentDriveId, newName } = req.body as z.infer<
        typeof copyFileSchema
      >;
      const destAccountId = targetAccountId ?? record.account.id;
      const copyName = newName || `Copy of ${record.file.name}`;

      if (destAccountId === record.account.id) {
        const accessToken = await resolveValidAccessToken(record.account.id, userId);
        const copied = await copyDriveFileSameAccount(
          accessToken,
          record.file.driveFileId,
          copyName,
          targetParentDriveId
        );
        await upsertDriveFileRecord(userId, record.account.id, record.account.email, copied);
        await refreshAccountQuota(record.account.id, accessToken);

        await logActivity({
          userId,
          accountId: record.account.id,
          action: 'file.copied',
          targetType: 'file',
          targetId: copied.id,
          targetName: copied.name,
          details: { mode: 'same_account' },
          ipAddress: req.ip,
        });

        res.status(201).json({ file: copied });
        return;
      }

      if (record.file.fileCategory === 'folder') {
        res.status(400).json({
          error:
            'Google Drive folders cannot be copied directly across accounts. Create a folder in the target account and copy files into it.',
        });
        return;
      }

      const targetAccount = await ConnectedAccountModel.findOne({
        id: destAccountId,
        userId,
      }).lean();
      if (!targetAccount) {
        res.status(404).json({ error: 'Destination Google account not found' });
        return;
      }

      if (!targetAccount.isUnlimitedQuota) {
        const remaining = Math.max(0, targetAccount.quotaLimitBytes - targetAccount.quotaUsageBytes);
        if (remaining < record.file.sizeBytes) {
          res.status(400).json({
            error: `Insufficient quota in ${targetAccount.email} to copy this file.`,
          });
          return;
        }
      }

      const [sourceToken, targetToken] = await Promise.all([
        resolveValidAccessToken(record.account.id, userId),
        resolveValidAccessToken(targetAccount.id, userId),
      ]);

      const downloaded = await downloadDriveFileBuffer(
        sourceToken,
        record.file.driveFileId,
        record.file.mimeType
      );

      const uploaded = await uploadDriveFileMultipart(
        targetToken,
        downloaded.buffer,
        copyName + downloaded.extension,
        downloaded.contentType,
        targetParentDriveId
      );

      await upsertDriveFileRecord(userId, targetAccount.id, targetAccount.email, uploaded);
      await refreshAccountQuota(targetAccount.id, targetToken);

      await logActivity({
        userId,
        accountId: targetAccount.id,
        action: 'file.copied',
        targetType: 'file',
        targetId: uploaded.id,
        targetName: uploaded.name,
        details: {
          mode: 'cross_account',
          sourceAccount: record.account.email,
          targetAccount: targetAccount.email,
        },
        ipAddress: req.ip,
      });

      res.status(201).json({ file: uploaded });
    } catch (error) {
      if (error instanceof DriveApiError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      console.error('Copy file error:', error);
      res.status(500).json({ error: 'Failed to copy file' });
    }
  }
);

router.delete('/:fileId', async (req: AuthRequest, res) => {
  try {
    const fileId = parsePositiveIntParam(req.params.fileId);
    if (!fileId) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const permanent = req.query.permanent === 'true';
    const userId = req.dbUser!.id;
    const record = await getOwnedFileWithAccount(fileId, userId);
    if (!record) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const accessToken = await resolveValidAccessToken(record.account.id, userId);
    if (permanent) {
      await deleteDriveFilePermanent(accessToken, record.file.driveFileId);
    } else {
      await updateDriveFileMetadata(accessToken, record.file.driveFileId, { trashed: true });
    }

    await DriveFileModel.deleteOne({ id: fileId, userId });
    await refreshAccountQuota(record.account.id, accessToken);

    await logActivity({
      userId,
      accountId: record.account.id,
      action: 'file.deleted',
      targetType: record.file.fileCategory === 'folder' ? 'folder' : 'file',
      targetId: record.file.driveFileId,
      targetName: record.file.name,
      details: { permanent },
      ipAddress: req.ip,
    });

    res.json({ deleted: true, permanent });
  } catch (error) {
    if (error instanceof DriveApiError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    console.error('Delete file error:', error);
    res.status(500).json({ error: 'Failed to delete file' });
  }
});

export default router;
