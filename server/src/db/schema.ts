import mongoose, { Schema, type Model } from 'mongoose';

export interface DrivePermissionItem {
  id: string;
  role: 'owner' | 'organizer' | 'fileOrganizer' | 'writer' | 'commenter' | 'reader';
  type: 'user' | 'group' | 'domain' | 'anyone';
  emailAddress?: string;
  displayName?: string;
  photoLink?: string;
}

interface CounterDoc {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterDoc>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false }
);

const CounterModel: Model<CounterDoc> =
  mongoose.models.Counter || mongoose.model<CounterDoc>('Counter', counterSchema, 'counters');

export async function getNextSequence(name: string): Promise<number> {
  const doc = await CounterModel.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return doc.seq;
}

export interface UserPreferences {
  theme: 'light' | 'dark' | 'high-contrast' | 'system';
  defaultView: 'list' | 'grid';
  pageSize: number;
  inactivityMinutes: number;
}

export interface UserDoc {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  passwordHash: string | null;
  preferences?: UserPreferences;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    id: { type: Number, required: true, unique: true, index: true },
    uid: { type: String, required: true, unique: true },
    email: { type: String, required: true, index: true },
    displayName: { type: String, default: null },
    avatarUrl: { type: String, default: null },
    role: { type: String, required: true, default: 'owner' },
    passwordHash: { type: String, default: null },
    preferences: {
      type: {
        theme: { type: String, enum: ['light', 'dark', 'high-contrast', 'system'], default: 'light' },
        defaultView: { type: String, enum: ['list', 'grid'], default: 'list' },
        pageSize: { type: Number, default: 25 },
        inactivityMinutes: { type: Number, default: 15 },
      },
      default: () => ({
        theme: 'light',
        defaultView: 'list',
        pageSize: 25,
        inactivityMinutes: 15,
      }),
    },
  },
  { timestamps: true, versionKey: false }
);

export const UserModel: Model<UserDoc> =
  mongoose.models.User || mongoose.model<UserDoc>('User', userSchema, 'users');

export interface ConnectedAccountDoc {
  id: number;
  userId: number;
  googleSub: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  accountType: string;
  domain: string | null;
  label: string | null;
  colorTag: string;
  scopes: string;
  encryptedAccessToken: string | null;
  encryptedRefreshToken: string | null;
  tokenExpiresAt: Date | null;
  quotaLimitBytes: number;
  quotaUsageBytes: number;
  quotaUsageInDriveBytes: number;
  quotaUsageInTrashBytes: number;
  isUnlimitedQuota: boolean;
  status: string;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const connectedAccountSchema = new Schema<ConnectedAccountDoc>(
  {
    id: { type: Number, required: true, unique: true, index: true },
    userId: { type: Number, required: true, index: true },
    googleSub: { type: String, required: true },
    email: { type: String, required: true },
    displayName: { type: String, default: null },
    avatarUrl: { type: String, default: null },
    accountType: { type: String, required: true, default: 'personal' },
    domain: { type: String, default: null },
    label: { type: String, default: null },
    colorTag: { type: String, required: true, default: '#2563EB' },
    scopes: { type: String, required: true },
    encryptedAccessToken: { type: String, default: null },
    encryptedRefreshToken: { type: String, default: null },
    tokenExpiresAt: { type: Date, default: null },
    quotaLimitBytes: { type: Number, required: true, default: 0 },
    quotaUsageBytes: { type: Number, required: true, default: 0 },
    quotaUsageInDriveBytes: { type: Number, required: true, default: 0 },
    quotaUsageInTrashBytes: { type: Number, required: true, default: 0 },
    isUnlimitedQuota: { type: Boolean, required: true, default: false },
    status: { type: String, required: true, default: 'connected' },
    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

connectedAccountSchema.index({ userId: 1, googleSub: 1 }, { unique: true });

export const ConnectedAccountModel: Model<ConnectedAccountDoc> =
  mongoose.models.ConnectedAccount ||
  mongoose.model<ConnectedAccountDoc>('ConnectedAccount', connectedAccountSchema, 'connected_accounts');

export interface DriveFileDoc {
  id: number;
  userId: number;
  accountId: number;
  driveFileId: string;
  name: string;
  mimeType: string;
  fileCategory: string;
  sizeBytes: number;
  parentDriveId: string | null;
  starred: boolean;
  trashed: boolean;
  shared: boolean;
  webViewLink: string | null;
  webContentLink: string | null;
  iconLink: string | null;
  thumbnailLink: string | null;
  ownerEmail: string | null;
  permissionsSummary: DrivePermissionItem[] | null;
  folderColor: string | null;
  driveCreatedTime: Date | null;
  driveModifiedTime: Date | null;
  indexedAt: Date;
}

const driveFileSchema = new Schema<DriveFileDoc>(
  {
    id: { type: Number, required: true, unique: true, index: true },
    userId: { type: Number, required: true },
    accountId: { type: Number, required: true },
    driveFileId: { type: String, required: true },
    name: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileCategory: { type: String, required: true, default: 'other' },
    sizeBytes: { type: Number, required: true, default: 0 },
    parentDriveId: { type: String, default: null },
    starred: { type: Boolean, required: true, default: false },
    trashed: { type: Boolean, required: true, default: false },
    shared: { type: Boolean, required: true, default: false },
    webViewLink: { type: String, default: null },
    webContentLink: { type: String, default: null },
    iconLink: { type: String, default: null },
    thumbnailLink: { type: String, default: null },
    ownerEmail: { type: String, default: null },
    permissionsSummary: { type: Schema.Types.Mixed, default: null },
    folderColor: { type: String, default: null },
    driveCreatedTime: { type: Date, default: null },
    driveModifiedTime: { type: Date, default: null },
    indexedAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

driveFileSchema.index({ accountId: 1, driveFileId: 1 }, { unique: true });
driveFileSchema.index({ userId: 1, name: 1 });
driveFileSchema.index({ userId: 1, fileCategory: 1 });
driveFileSchema.index({ accountId: 1, parentDriveId: 1 });

export const DriveFileModel: Model<DriveFileDoc> =
  mongoose.models.DriveFile ||
  mongoose.model<DriveFileDoc>('DriveFile', driveFileSchema, 'drive_files');

export interface SyncStateDoc {
  id: number;
  accountId: number;
  userId: number;
  startPageToken: string | null;
  syncStatus: string;
  syncMode: string;
  filesIndexed: number;
  changesProcessed: number;
  retryCount: number;
  lastError: string | null;
  lastStartedAt: Date | null;
  lastCompletedAt: Date | null;
  updatedAt: Date;
}

const syncStateSchema = new Schema<SyncStateDoc>(
  {
    id: { type: Number, required: true, unique: true, index: true },
    accountId: { type: Number, required: true, unique: true },
    userId: { type: Number, required: true, index: true },
    startPageToken: { type: String, default: null },
    syncStatus: { type: String, required: true, default: 'idle' },
    syncMode: { type: String, required: true, default: 'full' },
    filesIndexed: { type: Number, required: true, default: 0 },
    changesProcessed: { type: Number, required: true, default: 0 },
    retryCount: { type: Number, required: true, default: 0 },
    lastError: { type: String, default: null },
    lastStartedAt: { type: Date, default: null },
    lastCompletedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: false, updatedAt: true }, versionKey: false }
);

export const SyncStateModel: Model<SyncStateDoc> =
  mongoose.models.SyncState ||
  mongoose.model<SyncStateDoc>('SyncState', syncStateSchema, 'sync_states');

export interface ActivityLogDoc {
  id: number;
  userId: number;
  accountId: number | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: Date;
}

const activityLogSchema = new Schema<ActivityLogDoc>(
  {
    id: { type: Number, required: true, unique: true, index: true },
    userId: { type: Number, required: true },
    accountId: { type: Number, default: null },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: String, default: null },
    targetName: { type: String, default: null },
    details: { type: Schema.Types.Mixed, default: null },
    ipAddress: { type: String, default: null },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

activityLogSchema.index({ userId: 1, createdAt: -1 });

export const ActivityLogModel: Model<ActivityLogDoc> =
  mongoose.models.ActivityLog ||
  mongoose.model<ActivityLogDoc>('ActivityLog', activityLogSchema, 'activity_logs');
