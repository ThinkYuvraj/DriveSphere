# DriveSphere Architecture & Repository Blueprint

## 1. System Architecture Diagram

```mermaid
flowchart TB
  subgraph Client["React 19 + TypeScript SPA (Vite + Tailwind CSS + TanStack Query)"]
    AuthUI["Firebase Auth + Multi-Account Google OAuth Linker"]
    Dashboard["Aggregate Storage Analytics & Account Cards"]
    Explorer["Cross-Account File Explorer (Grid/List, Preview, Upload)"]
    Allocator["Smart Storage Allocator & Permission Manager"]
  end

  subgraph EdgeSecurity["Express Security Middleware"]
    Helmet["Helmet CSP & Security Headers"]
    CORS["Origin-Verified CORS"]
    RateLimit["Per-User & Per-Account Rate Limiter"]
    AuthGuard["Firebase Admin ID Token Verification + RBAC"]
    ZodVal["Zod Schema Validation"]
  end

  subgraph CoreServices["Modular Backend Services"]
    Crypto["AES-256-GCM Token Encryption & Scrypt Hasher"]
    DriveClient["Google Drive API v3 Client (Exponential Backoff)"]
    SyncEngine["Drive Changes API Incremental Sync Engine"]
    SmartRouter["Smart Storage Allocation Recommender"]
    AuditService["Immutable Activity & Audit Logger"]
  end

  subgraph Persistence["Cloud SQL (PostgreSQL) via Drizzle ORM"]
    UsersTbl[(users)]
    AccountsTbl[(connected_accounts)]
    FilesTbl[(drive_files)]
    SyncTbl[(sync_states)]
    AuditTbl[(activity_logs)]
  end

  subgraph GoogleCloud["Google Cloud & Workspace APIs"]
    FirebaseAuth["Firebase Authentication / Google OAuth 2.0"]
    DriveAPI["Google Drive API v3 (files, about, changes, permissions)"]
  end

  Client --> EdgeSecurity
  EdgeSecurity --> CoreServices
  AuthUI <--> FirebaseAuth
  CoreServices <--> Persistence
  DriveClient <--> DriveAPI
  SyncEngine <--> DriveAPI
```

## 2. Incremental Sync & Multi-Account Data Flow

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant SPA as DriveSphere Frontend
  participant API as Express Backend
  participant DB as PostgreSQL (Cloud SQL)
  participant Drive as Google Drive API v3

  User->>SPA: Connect Google / Workspace Account
  SPA->>Drive: Google OAuth Popup (drive scope + select_account)
  Drive-->>SPA: Account Profile + OAuth Access Token
  SPA->>API: POST /api/accounts/connect (Bearer Firebase ID Token)
  API->>Drive: GET /drive/v3/about?fields=user,storageQuota
  Drive-->>API: Quota Limit, Usage, Drive Usage, Trash Usage
  API->>DB: Encrypt & Upsert connected_accounts + initialize sync_states
  API->>Drive: GET /drive/v3/changes/startPageToken
  Drive-->>API: startPageToken
  API->>Drive: GET /drive/v3/files (paginated metadata index)
  API->>DB: Upsert drive_files & update sync_states
  API-->>SPA: Account Connected + Aggregate Analytics

  Note over API,Drive: Subsequent Syncs use Drive Changes API
  SPA->>API: POST /api/sync/:accountId
  API->>Drive: GET /drive/v3/changes?pageToken=...
  Drive-->>API: Modified/Removed Files + newStartPageToken
  API->>DB: Apply delta updates + log sync.incremental
```

## 3. Repository Structure

```text
drivesphere/
├── docs/
│   ├── ARCHITECTURE.md          # System diagrams, security model & repo blueprint
│   ├── API_CONTRACTS.md         # REST API contracts & Zod payload specs
│   ├── GOOGLE_CLOUD_SETUP.md    # GCP & OAuth 2.0 setup guide
│   └── ROADMAP.md               # Phased implementation roadmap
├── src/
│   ├── db/
│   │   ├── index.ts             # Lazy pg Pool (Object Method) + Drizzle instance
│   │   ├── schema.ts            # PostgreSQL tables, indexes & relations
│   │   └── drizzle.config.ts    # Drizzle Kit admin migration config
│   ├── server/
│   │   ├── middleware/
│   │   │   ├── auth.ts          # Firebase ID token verification & user upsert
│   │   │   ├── security.ts      # Helmet, CORS, CSRF origin check, rate limiting
│   │   │   └── validate.ts      # Zod request validation helpers
│   │   ├── services/
│   │   │   ├── crypto.ts        # AES-256-GCM token encryption & scrypt hashing
│   │   │   ├── driveClient.ts   # Google Drive API v3 wrapper with quota backoff
│   │   │   ├── syncEngine.ts    # Full & Changes API incremental synchronization
│   │   │   ├── storageRouter.ts # Smart storage allocation & quota guardrails
│   │   │   └── auditLogger.ts   # Persistent security & file activity logging
│   │   └── routes/
│   │       ├── accounts.ts      # Connect, label, disconnect, refresh accounts
│   │       ├── files.ts         # Cross-account explorer, upload, copy, move, preview
│   │       ├── permissions.ts   # Drive viewer/commenter/editor sharing API
│   │       ├── sync.ts          # Sync triggers, background status & retry controls
│   │       └── analytics.ts     # Aggregate & per-account storage telemetry
│   ├── lib/
│   │   ├── firebase.ts          # Primary auth & secondary multi-account popup linker
│   │   ├── api.ts               # Typed API client with in-memory token caching
│   │   └── format.ts            # Byte formatting, MIME categorization & dates
│   ├── components/
│   │   ├── Sidebar.tsx          # Workspace navigation & connected accounts list
│   │   ├── TopBar.tsx           # Global search, upload CTA & user profile menu
│   │   ├── StorageAnalytics.tsx # Aggregate capacity cards & Recharts breakdowns
│   │   ├── AccountCards.tsx     # Individual account quota cards & sync controls
│   │   ├── FileExplorer.tsx     # Grid/List views, folder breadcrumbs, sort/filter
│   │   ├── FilePreviewModal.tsx # Metadata, permission manager & content preview
│   │   ├── UploadModal.tsx      # Smart storage allocation recommendation + upload
│   │   ├── ActivityPanel.tsx    # Audit & sync activity stream
│   │   └── ConfirmDialog.tsx    # Explicit confirmation for destructive Drive actions
│   ├── App.tsx                  # TanStack Query provider & authenticated shell
│   └── index.css                # Tailwind v4 design tokens & typography
├── tests/
│   └── api.test.ts              # Integration & security unit tests
├── server.ts                    # Express + Vite unified entry point (port 3000)
├── Dockerfile                   # Multi-stage production container image
├── docker-compose.yml           # Local PostgreSQL + DriveSphere stack
└── .env.example                 # Environment configuration template
```
