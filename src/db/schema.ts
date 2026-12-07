import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface DrivePermissionItem {
  id: string;
  role: 'owner' | 'organizer' | 'fileOrganizer' | 'writer' | 'commenter' | 'reader';
  type: 'user' | 'group' | 'domain' | 'anyone';
  emailAddress?: string;
  displayName?: string;
  photoLink?: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('owner'),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const connectedAccounts = pgTable(
  'connected_accounts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    googleSub: text('google_sub').notNull(),
    email: text('email').notNull(),
    displayName: text('display_name'),
    avatarUrl: text('avatar_url'),
    accountType: text('account_type').notNull().default('personal'),
    domain: text('domain'),
    label: text('label'),
    colorTag: text('color_tag').notNull().default('#2563EB'),
    scopes: text('scopes').notNull(),
    encryptedAccessToken: text('encrypted_access_token'),
    encryptedRefreshToken: text('encrypted_refresh_token'),
    tokenExpiresAt: timestamp('token_expires_at'),
    quotaLimitBytes: bigint('quota_limit_bytes', { mode: 'number' }).notNull().default(0),
    quotaUsageBytes: bigint('quota_usage_bytes', { mode: 'number' }).notNull().default(0),
    quotaUsageInDriveBytes: bigint('quota_usage_in_drive_bytes', { mode: 'number' }).notNull().default(0),
    quotaUsageInTrashBytes: bigint('quota_usage_in_trash_bytes', { mode: 'number' }).notNull().default(0),
    isUnlimitedQuota: boolean('is_unlimited_quota').notNull().default(false),
    status: text('status').notNull().default('connected'),
    lastSyncedAt: timestamp('last_synced_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('connected_accounts_user_sub_idx').on(table.userId, table.googleSub),
    index('connected_accounts_user_idx').on(table.userId),
  ]
);

export const driveFiles = pgTable(
  'drive_files',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => connectedAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    driveFileId: text('drive_file_id').notNull(),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileCategory: text('file_category').notNull().default('other'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    parentDriveId: text('parent_drive_id'),
    starred: boolean('starred').notNull().default(false),
    trashed: boolean('trashed').notNull().default(false),
    shared: boolean('shared').notNull().default(false),
    webViewLink: text('web_view_link'),
    webContentLink: text('web_content_link'),
    iconLink: text('icon_link'),
    thumbnailLink: text('thumbnail_link'),
    ownerEmail: text('owner_email'),
    permissionsSummary: jsonb('permissions_summary').$type<DrivePermissionItem[]>(),
    driveCreatedTime: timestamp('drive_created_time'),
    driveModifiedTime: timestamp('drive_modified_time'),
    indexedAt: timestamp('indexed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('drive_files_account_file_idx').on(table.accountId, table.driveFileId),
    index('drive_files_user_name_idx').on(table.userId, table.name),
    index('drive_files_user_cat_idx').on(table.userId, table.fileCategory),
    index('drive_files_account_parent_idx').on(table.accountId, table.parentDriveId),
  ]
);

export const syncStates = pgTable(
  'sync_states',
  {
    id: serial('id').primaryKey(),
    accountId: integer('account_id')
      .references(() => connectedAccounts.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    startPageToken: text('start_page_token'),
    syncStatus: text('sync_status').notNull().default('idle'),
    syncMode: text('sync_mode').notNull().default('full'),
    filesIndexed: integer('files_indexed').notNull().default(0),
    changesProcessed: integer('changes_processed').notNull().default(0),
    retryCount: integer('retry_count').notNull().default(0),
    lastError: text('last_error'),
    lastStartedAt: timestamp('last_started_at'),
    lastCompletedAt: timestamp('last_completed_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('sync_states_user_idx').on(table.userId)]
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id').references(() => connectedAccounts.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    targetName: text('target_name'),
    details: jsonb('details').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('activity_logs_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  connectedAccounts: many(connectedAccounts),
  driveFiles: many(driveFiles),
  syncStates: many(syncStates),
  activityLogs: many(activityLogs),
}));

export const connectedAccountsRelations = relations(connectedAccounts, ({ one, many }) => ({
  owner: one(users, {
    fields: [connectedAccounts.userId],
    references: [users.id],
  }),
  files: many(driveFiles),
  syncState: one(syncStates, {
    fields: [connectedAccounts.id],
    references: [syncStates.accountId],
  }),
  activityLogs: many(activityLogs),
}));

export const driveFilesRelations = relations(driveFiles, ({ one }) => ({
  owner: one(users, {
    fields: [driveFiles.userId],
    references: [users.id],
  }),
  account: one(connectedAccounts, {
    fields: [driveFiles.accountId],
    references: [connectedAccounts.id],
  }),
}));

export const syncStatesRelations = relations(syncStates, ({ one }) => ({
  owner: one(users, {
    fields: [syncStates.userId],
    references: [users.id],
  }),
  account: one(connectedAccounts, {
    fields: [syncStates.accountId],
    references: [connectedAccounts.id],
  }),
}));

export const activityLogsRelations = relations(activityLogs, ({ one }) => ({
  owner: one(users, {
    fields: [activityLogs.userId],
    references: [users.id],
  }),
  account: one(connectedAccounts, {
    fields: [activityLogs.accountId],
    references: [connectedAccounts.id],
  }),
}));
