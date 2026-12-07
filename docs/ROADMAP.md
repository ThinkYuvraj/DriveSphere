# DriveSphere Development Roadmap

## Phase 1: Architecture, Schema & Infrastructure
- System architecture diagrams (multi-account OAuth, Drive API v3, Cloud SQL PostgreSQL)
- Repository modular layout & REST API contracts
- Drizzle ORM PostgreSQL schema (`users`, `connected_accounts`, `drive_files`, `sync_states`, `activity_logs`)
- Docker & environment configuration

## Phase 2: Security, Authentication & Multi-Account OAuth
- Firebase Admin token verification middleware & RBAC (`owner`, `admin`, `member`)
- AES-256-GCM token encryption & `scrypt` passcode hashing
- Helmet, origin-verified CORS, CSRF origin guard, and Express rate limiting
- Multi-account Google popup linker (`select_account`) for unlimited Gmail & Workspace accounts

## Phase 3: Google Drive API v3 & Sync Engine
- Drive API client with exponential backoff & quota error handling
- Account quota ingestion (`about.get`) & file metadata indexing (`files.list`)
- Incremental sync engine via Google Drive Changes API (`changes.getStartPageToken` & `changes.list`)
- Smart storage allocation recommender (`GET /api/analytics/recommend-destination`)

## Phase 4: Unified File Operations & Permissions
- Cross-account search, filtering, sorting, pagination, and folder navigation
- Multipart upload, download/Workspace export, rename, star, move, trash/delete
- Cross-account copy (streaming download -> upload with quota check)
- Viewer, commenter, and editor permission management

## Phase 5: SaaS Dashboard UI, Testing & Deployment
- White & blue SaaS dashboard with Recharts storage analytics, account cards, and file explorer
- Confirmation dialogs for all destructive Drive mutations
- Integration & security unit tests (`npm test`), TypeScript lint (`npm run lint`), and production build (`npm run build`)
