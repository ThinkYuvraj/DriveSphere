import assert from 'node:assert/strict';
import test from 'node:test';
import { encryptToken, decryptToken, hashPassword, verifyPassword } from '../src/server/services/crypto.ts';
import {
  computeAccountQuotaMetrics,
  recommendUploadDestination,
} from '../src/server/services/storageRouter.ts';
import { categorizeMimeType, getWorkspaceExportMime } from '../src/server/services/driveClient.ts';
import { isOriginAllowed } from '../src/server/middleware/security.ts';

test('CryptoService encrypts and decrypts OAuth tokens using AES-256-GCM', () => {
  const secret = 'ya29.a0AfH6SMC_real_sample_token_value_12345';
  const encrypted = encryptToken(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(encrypted.split('.').length, 3);
  assert.equal(decryptToken(encrypted), secret);
  assert.equal(decryptToken('invalid.payload'), null);
});

test('CryptoService hashes and verifies workspace passcodes with scrypt', () => {
  const hash = hashPassword('DriveSphere!2026');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('DriveSphere!2026', hash), true);
  assert.equal(verifyPassword('WrongPasscode', hash), false);
});

test('StorageRouter computes aggregate quota metrics without merging separate limits', () => {
  const metrics = computeAccountQuotaMetrics([
    {
      id: 1,
      email: 'personal@gmail.com',
      label: 'Personal',
      accountType: 'personal',
      colorTag: '#2563EB',
      status: 'connected',
      isUnlimitedQuota: false,
      quotaLimitBytes: 15 * 1024 ** 3,
      quotaUsageBytes: 10 * 1024 ** 3,
      quotaUsageInDriveBytes: 9 * 1024 ** 3,
      quotaUsageInTrashBytes: 1 * 1024 ** 3,
    },
    {
      id: 2,
      email: 'work@company.com',
      label: 'Work',
      accountType: 'workspace',
      colorTag: '#059669',
      status: 'connected',
      isUnlimitedQuota: false,
      quotaLimitBytes: 100 * 1024 ** 3,
      quotaUsageBytes: 20 * 1024 ** 3,
      quotaUsageInDriveBytes: 20 * 1024 ** 3,
      quotaUsageInTrashBytes: 0,
    },
  ]);

  assert.equal(metrics.aggregate.accountCount, 2);
  assert.equal(metrics.aggregate.totalCapacityBytes, 115 * 1024 ** 3);
  assert.equal(metrics.aggregate.totalUsedBytes, 30 * 1024 ** 3);
  assert.equal(metrics.aggregate.totalAvailableBytes, 85 * 1024 ** 3);
  assert.equal(metrics.perAccount[1].utilizationPercent, 20);
});

test('StorageRouter recommends optimal upload destination based on headroom and utilization', () => {
  const rec = recommendUploadDestination(
    [
      {
        id: 1,
        email: 'nearlyfull@gmail.com',
        label: 'Full',
        accountType: 'personal',
        colorTag: '#2563EB',
        status: 'connected',
        isUnlimitedQuota: false,
        quotaLimitBytes: 15 * 1024 ** 3,
        quotaUsageBytes: 14.8 * 1024 ** 3,
      },
      {
        id: 2,
        email: 'spacious@company.com',
        label: 'Spacious',
        accountType: 'workspace',
        colorTag: '#059669',
        status: 'connected',
        isUnlimitedQuota: false,
        quotaLimitBytes: 100 * 1024 ** 3,
        quotaUsageBytes: 10 * 1024 ** 3,
      },
      {
        id: 3,
        email: 'expired@gmail.com',
        label: 'Expired',
        accountType: 'personal',
        colorTag: '#D97706',
        status: 'token_expired',
        isUnlimitedQuota: false,
        quotaLimitBytes: 100 * 1024 ** 3,
        quotaUsageBytes: 0,
      },
    ],
    500 * 1024 ** 2
  );

  assert.equal(rec.recommendedAccountId, 2);
  assert.equal(rec.candidates.find((c) => c.accountId === 1)?.eligible, false);
  assert.equal(rec.candidates.find((c) => c.accountId === 3)?.eligible, false);
});

test('DriveClient categorizes MIME types and Google Workspace export targets accurately', () => {
  assert.equal(categorizeMimeType('application/vnd.google-apps.folder'), 'folder');
  assert.equal(categorizeMimeType('application/vnd.google-apps.document'), 'document');
  assert.equal(categorizeMimeType('application/vnd.google-apps.spreadsheet'), 'spreadsheet');
  assert.equal(categorizeMimeType('application/pdf'), 'pdf');
  assert.equal(categorizeMimeType('image/png'), 'image');

  const docExport = getWorkspaceExportMime('application/vnd.google-apps.document');
  assert.equal(docExport?.exportMime, 'application/pdf');
  assert.equal(docExport?.ext, '.pdf');
});

test('Security CORS origin validation permits local, run.app, and ai.studio HTTPS origins and blocks untrusted origins', () => {
  assert.equal(isOriginAllowed('http://localhost:3000'), true);
  assert.equal(isOriginAllowed('https://drivesphere-app.asia-east1.run.app'), true);
  assert.equal(isOriginAllowed('https://drivesphereyuvraj.ai.studio'), true);
  assert.equal(isOriginAllowed('https://evil-attacker.example.com'), false);
});
