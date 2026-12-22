# DriveSphere

**Unified multi-account Google Drive management platform** — aggregate storage analytics, cross-account file search, smart upload allocation, permission management, and incremental synchronization across all your Google Drive accounts, in one dashboard.

🔗 **Live demo:** https://drivesphere-qcfu.onrender.com
💚 **Health check:** https://drivesphere-qcfu.onrender.com/api/health

> Note: the demo runs on a free-tier host, so the first request after idle time may take ~30–60 seconds while the service wakes up.

## Features

- **Multi-account dashboard** — connect several Google accounts and see them in one place
- **Aggregate storage analytics** — total usage and per-account breakdown with charts
- **Cross-account file search** — find a file without remembering which account it's in
- **Smart upload allocation** — uploads are routed to the account with the most free space
- **Permission management** — view and manage sharing permissions across accounts
- **Incremental synchronization** — keeps account metadata fresh without full rescans
- **AI assistance** — server-side Gemini integration for smart file insights

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, TanStack Query, Recharts, Motion, Lucide icons |
| Backend | Node.js, Express 4, TypeScript |
| Data | PostgreSQL (Drizzle ORM), MongoDB (Mongoose), Firebase / Firestore |
| Security | Helmet, express-rate-limit, Zod validation, AES-256-GCM token encryption |
| AI | Google Gemini (`@google/genai`) |
| Deployment | Render (backend), Vercel config included, Docker / docker-compose |

## Project structure

```
client/    React + Vite frontend
server/    Express + TypeScript API
docs/      Architecture, API contracts, Google Cloud setup, roadmap
tests/     API tests (node:test via tsx)
scripts/   Dev tooling
```

## Getting started

### Prerequisites

- Node.js 20+
- A Google Cloud project with the Drive API enabled (see [docs/GOOGLE_CLOUD_SETUP.md](docs/GOOGLE_CLOUD_SETUP.md))

### Setup

```bash
git clone https://github.com/ThinkYuvraj/DriveSphere.git
cd DriveSphere
npm install
cp .env.example .env   # then fill in your values
npm run dev
```

### Environment variables

See [`.env.example`](.env.example) for the full list. The important ones:

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini AI API calls |
| `APP_URL` | Public URL where the app is hosted |
| `ENCRYPTION_KEY` | 32-byte hex / strong passphrase for AES-256-GCM token encryption |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional server-side OAuth for offline refresh-token flows |
| `CORS_ORIGIN` | Optional comma-separated allowed CORS origins for production |
| `SQL_*` | Cloud SQL connection settings |

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run client + server together for development |
| `npm run dev:server` | API server only |
| `npm run dev:client` | Vite frontend only |
| `npm run build` | Production build of the client |
| `npm start` | Start the API server |
| `npm test` | Run API tests |
| `npm run lint` | Type-check with `tsc --noEmit` |

### Docker

```bash
docker compose up --build
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API contracts](docs/API_CONTRACTS.md)
- [Google Cloud setup](docs/GOOGLE_CLOUD_SETUP.md)
- [Roadmap](docs/ROADMAP.md)

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to discuss what you'd like to change, and run `npm test` and `npm run lint` before submitting.

---

Built by [Yuvraj Singh](https://github.com/ThinkYuvraj). If DriveSphere is useful to you, a ⭐ helps others find it.
