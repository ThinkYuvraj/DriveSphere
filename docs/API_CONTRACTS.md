# DriveSphere REST API Contracts

All `/api/*` endpoints (except `/api/health`) require `Authorization: Bearer <Firebase_ID_Token>`. Mutating routes enforce origin verification, Zod payload validation, strict `userId` isolation, and per-user rate limiting.

## Authentication & Session

- `GET /api/me` — Returns authenticated user profile, role (`owner` | `admin` | `member`), and account count.
- `POST /api/security/passcode` — Sets or updates an optional server-hashed (`scrypt`) workspace lock passcode.

## Connected Google Accounts

- `GET /api/accounts` — Lists all connected Google / Workspace accounts for the authenticated user, including storage quota (`quotaLimitBytes`, `quotaUsageBytes`, `quotaUsageInDriveBytes`, `quotaUsageInTrashBytes`) and sync state.
- `POST /api/accounts/connect` — Validates a Google OAuth access token via Drive `about.get`, encrypts tokens with AES-256-GCM, persists account metadata in `connected_accounts`, initializes `sync_states`, and triggers an initial index sync.
  - Body: `{ accessToken: string, refreshToken?: string, expiresIn?: number, label?: string, colorTag?: string }`
- `PATCH /api/accounts/:accountId` — Updates account nickname (`label`) or `colorTag`.
- `DELETE /api/accounts/:accountId` — Disconnects account, purges cached file index & encrypted tokens for that account, and logs `account.disconnected`.

## Aggregate Storage Analytics & Smart Allocation

- `GET /api/analytics/storage` — Computes aggregate capacity across connected accounts (clearly separating each account's independent quota pool without misrepresenting them as physically merged), file category distribution, and account utilization percentages.
- `GET /api/analytics/recommend-destination?fileSizeBytes=<n>` — Evaluates connected accounts with valid tokens and sufficient remaining quota to recommend the optimal upload target (accounting for available headroom, percentage utilization, and Workspace/personal limits).

## Cross-Account File Explorer & Operations

- `GET /api/files` — Unified cross-account query supporting:
  - `q` (search query), `accountId` (`all` or numeric ID), `category` (`all` | `folder` | `document` | `spreadsheet` | `presentation` | `pdf` | `image` | `video` | `audio` | `archive` | `other`), `parentId`, `starred` (`true` | `false`), `trashed` (`true` | `false`), `sortBy` (`modified` | `name` | `size`), `sortDir` (`asc` | `desc`), `page`, `limit`.
- `POST /api/files/folder` — Creates a folder in the specified account (`{ accountId, name, parentDriveId? }`).
- `POST /api/files/upload` — Multipart upload (`multipart/form-data`) directly streamed to Google Drive v3 multipart upload API on the chosen account after verifying available quota.
- `GET /api/files/:fileId/download` — Streams file content (or exports Google Workspace Docs/Sheets/Slides to PDF/XLSX/PPTX) from Drive API v3.
- `GET /api/files/:fileId/preview` — Returns safe preview metadata, webViewLink, or text/image preview stream.
- `PATCH /api/files/:fileId` — Rename, star/unstar, or move file between folders within the same account (`{ name?, starred?, addParentId?, removeParentId? }`).
- `POST /api/files/:fileId/copy` — Copies a file within an account OR across two connected accounts (when downloadable/exportable, downloading from source Drive and uploading to target Drive while respecting permissions and target quota).
- `DELETE /api/files/:fileId` — Moves a file to trash (`trashed: true`) or permanently deletes (`permanent: true`) after explicit client confirmation.

## Sharing & Permission Management

- `GET /api/files/:fileId/permissions` — Fetches live permissions list from Google Drive API v3 (`reader`, `commenter`, `writer`, `owner`).
- `POST /api/files/:fileId/permissions` — Grants `reader` (viewer), `commenter`, or `writer` (editor) access to a user email or `anyone` link.
- `PATCH /api/files/:fileId/permissions/:permissionId` — Updates an existing permission role.
- `DELETE /api/files/:fileId/permissions/:permissionId` — Revokes a non-owner permission.

## Synchronization & Audit Logs

- `POST /api/sync/:accountId` — Runs incremental sync via Google Drive Changes API (`changes.list` using stored `startPageToken`), falling back to full re-index if the page token is invalidated (`410 Gone`).
- `POST /api/sync/all` — Sequentially syncs all connected accounts with valid tokens and returns per-account sync results.
- `GET /api/activity` — Paginated audit log of account connections, file operations, permission changes, and sync runs.
