import React from 'react';
import { ArrowLeft, HardDrive, ShieldCheck } from 'lucide-react';

interface LegalPageProps {
  type: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ type, onBack }) => {
  const isPrivacy = type === 'privacy';

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFD] text-[#1F1F1F] flex flex-col">
      <header className="h-16 px-4 sm:px-6 bg-white border-b border-[#E1E3E1] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B57D0] text-white">
            <HardDrive className="h-4 w-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#1F1F1F]">
            DriveSphere
          </span>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#0B57D0] hover:bg-[#E8F0FE] rounded-full transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to DriveSphere</span>
        </button>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8">
        <article className="rounded-2xl bg-white border border-[#E1E3E1] p-6 sm:p-10 space-y-6 text-sm leading-relaxed text-[#444746]">
          <div className="space-y-2 border-b border-[#E1E3E1] pb-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B57D0]">
              <ShieldCheck className="h-4 w-4" />
              <span>DriveSphere Legal</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1F1F]">
              {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
            </h1>
            <p className="text-xs text-[#747775]">Last updated: December 13, 2026</p>
          </div>

          {isPrivacy ? (
            <>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">1. Information We Access</h2>
                <p>
                  DriveSphere enables you to connect and manage multiple personal and Workspace Google Drive accounts from a single unified interface. When you authenticate and connect a Google account, DriveSphere requests access to:
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Profile Information (<code>openid</code>, <code>email</code>, <code>profile</code>):</strong> Used to identify your connected Google accounts, display your name/avatar, and isolate your workspace data.
                  </li>
                  <li>
                    <strong>Google Drive Data (<code>https://www.googleapis.com/auth/drive</code>):</strong> Used solely at your explicit direction to list, search, preview, upload, organize, rename, copy, share, and delete files or folders across your connected Google Drive accounts, and to display storage quota metrics.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">
                  2. Google API Services User Data Policy (Limited Use)
                </h2>
                <p>
                  DriveSphere&apos;s use and transfer to any other app of information received from Google APIs adheres to the{' '}
                  <a
                    href="https://developers.google.com/terms/api-data-user-data-policy"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#0B57D0] underline"
                  >
                    Google API Services User Data Policy
                  </a>
                  , including the Limited Use requirements. We do not sell your Google Drive data, do not use your files for advertising, and do not share your Drive data with third parties or AI training pipelines.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">
                  3. Data Storage, Encryption &amp; Retention
                </h2>
                <p>
                  OAuth access and refresh tokens are encrypted at rest using AES-256-GCM before storage. File metadata (names, MIME types, sizes, modified timestamps, and Drive IDs) is indexed in your workspace database to enable fast cross-account search. Actual file binaries remain stored in your Google Drive accounts.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">
                  4. Revoking Access &amp; Deleting Data
                </h2>
                <p>
                  You can disconnect any Google Drive account from DriveSphere at any time, which immediately removes its encrypted tokens and indexed metadata from DriveSphere without affecting your actual files in Google Drive. You can also revoke DriveSphere&apos;s access at any time via your{' '}
                  <a
                    href="https://myaccount.google.com/permissions"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#0B57D0] underline"
                  >
                    Google Account Permissions
                  </a>
                  .
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">5. Contact</h2>
                <p>
                  For privacy questions or data deletion requests, contact the workspace administrator at{' '}
                  <a href="mailto:yuvrajsingh9639677118@gmail.com" className="text-[#0B57D0] underline">
                    yuvrajsingh9639677118@gmail.com
                  </a>
                  .
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">1. Acceptance of Terms</h2>
                <p>
                  By accessing or using DriveSphere, you agree to be bound by these Terms of Service and all applicable laws and regulations.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">2. Description of Service</h2>
                <p>
                  DriveSphere provides a unified management dashboard for connecting multiple Google Drive accounts, viewing storage quotas, searching indexed file metadata, and performing user-initiated file operations (upload, download, rename, move, share, copy, and delete).
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">3. User Responsibilities</h2>
                <p>
                  You are responsible for maintaining the confidentiality of your DriveSphere login credentials and for all actions performed through your connected Google accounts. DriveSphere respects native Google Drive permissions and individual account storage quotas.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">4. Limitation of Liability</h2>
                <p>
                  DriveSphere is provided &ldquo;as is&rdquo; without warranties of any kind. File storage availability and quota enforcement remain governed by Google LLC under your Google Account terms.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[#1F1F1F]">5. Contact</h2>
                <p>
                  Questions regarding these terms may be sent to{' '}
                  <a href="mailto:yuvrajsingh9639677118@gmail.com" className="text-[#0B57D0] underline">
                    yuvrajsingh9639677118@gmail.com
                  </a>
                  .
                </p>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
};
