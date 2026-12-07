# Google Cloud & OAuth 2.0 Setup Documentation

## 1. Google Cloud Project Configuration

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create your project.
2. Enable the **Google Drive API** (`drive.googleapis.com`) and **Identity Toolkit / Firebase Authentication** in **APIs & Services > Library**.
3. Configure the **OAuth Consent Screen**:
   - Choose **External** (for Gmail + Workspace accounts) or **Internal** (Workspace-only).
   - Add Application Name: `DriveSphere`.
   - Add Scopes:
     - `openid`
     - `email`
     - `profile`
     - `https://www.googleapis.com/auth/drive`
   - While in Testing mode, add test Gmail/Workspace accounts under **Test Users**, or submit for OAuth verification for public multi-account usage.

## 2. Credentials & Authorized Origins

1. In **APIs & Services > Credentials**, ensure your Web OAuth 2.0 Client ID includes your hosted origins under **Authorized JavaScript origins** and **Authorized redirect URIs**:
   - Firebase Auth handler URL: `https://<project-id>.firebaseapp.com/__/auth/handler`
   - Hosted application URL (`APP_URL`)
2. Never hardcode OAuth secrets in source code. Provide runtime secrets via environment variables:
   - `ENCRYPTION_KEY`: 32-byte encryption key for AES-256-GCM token encryption at rest.
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (optional for self-hosted server-side offline `refresh_token` exchange).
   - `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` for Cloud SQL PostgreSQL.

## 3. Quota & Permission Guardrails

- **Separate Account Quotas**: Google Drive enforces storage quotas per Google account. DriveSphere computes aggregate visibility across accounts while always validating each upload or cross-account copy against the **target account's** remaining quota (`quotaLimitBytes - quotaUsageBytes`).
- **Workspace Permissions**: Shared files where the connected account only holds `reader` or `commenter` permissions cannot be renamed, moved, or deleted in Drive. DriveSphere surfaces permission errors cleanly without masking Google Drive ACL rules.
- **API Rate Limiting**: Drive API calls use bounded exponential backoff with jitter on `429` / `403 rateLimitExceeded` responses and enforce per-user Express rate limits.
