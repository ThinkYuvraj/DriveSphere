import React, { useState } from 'react';
import {
  getSavedSoundPreset,
  NOTIFICATION_SOUND_PRESETS,
  playNotificationSound,
  SOUND_PRESET_KEY,
  type NotificationSoundPreset,
} from './Toaster.tsx';
import {
  Clock,
  Contrast,
  FolderCog,
  KeyRound,
  LayoutGrid,
  List,
  LogOut,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sun,
  Volume2,
  User,
} from 'lucide-react';
import type { UserProfile } from '../lib/api.ts';

export type ThemeMode = 'light' | 'dark' | 'high-contrast' | 'system';
type SettingsTab = 'appearance' | 'explorer' | 'security' | 'passcode' | 'account';

interface SettingsPanelProps {
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  defaultView: 'list' | 'grid';
  onChangeDefaultView: (mode: 'list' | 'grid') => void;
  pageSize: number;
  onChangePageSize: (size: number) => void;
  inactivityMinutes: number;
  onUpdateInactivityMinutes: (minutes: number) => void;
  onSyncAll: () => void;
  syncingAll: boolean;
  hasAccounts: boolean;
  onUpdatePasscode: (passcode: string, currentPasscode?: string) => Promise<void>;
  user: UserProfile | null;
  onLogout: () => void;
}

const TIMEOUT_PRESETS = [
  { label: '5 minutes', value: 5 },
  { label: '15 minutes (Recommended)', value: 15 },
  { label: '30 minutes', value: 30 },
  { label: '1 hour', value: 60 },
  { label: 'Never (Disabled)', value: 0 },
];

const PAGE_SIZES = [15, 25, 50, 100];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  theme,
  onChangeTheme,
  defaultView,
  onChangeDefaultView,
  pageSize,
  onChangePageSize,
  inactivityMinutes,
  onUpdateInactivityMinutes,
  onSyncAll,
  syncingAll,
  hasAccounts,
  onUpdatePasscode,
  user,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [selectedTimeout, setSelectedTimeout] = useState<number>(inactivityMinutes);
  const [customMinutes, setCustomMinutes] = useState<string>(
    inactivityMinutes > 0 && !TIMEOUT_PRESETS.some((p) => p.value === inactivityMinutes)
      ? String(inactivityMinutes)
      : ''
  );

  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [savingPasscode, setSavingPasscode] = useState(false);

  const handleSaveTimeout = (e: React.FormEvent) => {
    e.preventDefault();
    const customNum = Number(customMinutes);
    const finalMinutes =
      customMinutes.trim() && Number.isFinite(customNum) && customNum >= 1
        ? Math.min(240, Math.floor(customNum))
        : selectedTimeout;
    onUpdateInactivityMinutes(finalMinutes);
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasscode.length < 6) return;
    setSavingPasscode(true);
    try {
      await onUpdatePasscode(newPasscode, currentPasscode || undefined);
      setCurrentPasscode('');
      setNewPasscode('');
    } finally {
      setSavingPasscode(false);
    }
  };

  const SETTINGS_TABS: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'explorer', label: 'Explorer & Sync', icon: FolderCog },
    { id: 'security', label: 'Inactivity Timeout', icon: Clock },
    { id: 'passcode', label: 'Workspace Passcode', icon: KeyRound },
    { id: 'account', label: 'Account', icon: User },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
      {/* Dedicated Settings Sidebar */}
      <aside className="sm:w-52 shrink-0 border-b sm:border-b-0 sm:border-r border-[#E1E3E1] bg-[#F8FAFD] p-2.5 sm:p-3 flex sm:flex-col gap-1 overflow-x-auto">
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#C2E7FF] text-[#001D35]'
                  : 'text-[#444746] hover:bg-[#E9EEF6]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Settings Content Pane */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
        {activeTab === 'appearance' && (
          <section className="rounded-2xl border border-[#E1E3E1] bg-white p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#1F1F1F]">Appearance</h2>
              <p className="text-xs text-[#444746] mt-0.5">
                Choose Light, Dark, High Contrast (pure black), or follow your device&apos;s system theme.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'high-contrast', label: 'High Contrast', icon: Contrast },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeTheme(item.id)}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#C2E7FF] border-transparent text-[#001D35]'
                        : 'bg-[#F8FAFD] border-[#E1E3E1] text-[#444746] hover:bg-[#F0F4F9]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {activeTab === 'explorer' && (
          <section className="rounded-2xl border border-[#E1E3E1] bg-white p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-[#1F1F1F]">File Explorer &amp; Sync</h2>
          <p className="text-xs text-[#444746] mt-0.5">
            Configure default file layout, page density, and manual synchronization.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#444746]">Default View Mode</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeDefaultView('list')}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                  defaultView === 'list'
                    ? 'bg-[#C2E7FF] border-transparent text-[#001D35]'
                    : 'bg-[#F8FAFD] border-[#E1E3E1] text-[#444746] hover:bg-[#F0F4F9]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeDefaultView('grid')}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                  defaultView === 'grid'
                    ? 'bg-[#C2E7FF] border-transparent text-[#001D35]'
                    : 'bg-[#F8FAFD] border-[#E1E3E1] text-[#444746] hover:bg-[#F0F4F9]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Grid</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="settings-page-size" className="block text-xs font-medium text-[#444746]">
              Files Per Page
            </label>
            <select
              id="settings-page-size"
              value={pageSize}
              onChange={(e) => onChangePageSize(Number(e.target.value))}
              className="w-full h-9 px-3 text-xs font-medium bg-[#F8FAFD] border border-[#E1E3E1] rounded-xl text-[#1F1F1F] focus:outline-none focus:border-[#0B57D0]"
            >
              {PAGE_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} items per page
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E1E3E1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[#444746]" />
            <span className="text-xs text-[#444746]">Notification sound</span>
          </div>
          <div className="flex items-center gap-2">
            <select
              defaultValue={getSavedSoundPreset()}
              onChange={(e) => {
                const val = e.target.value as NotificationSoundPreset;
                try {
                  localStorage.setItem(SOUND_PRESET_KEY, val);
                  localStorage.setItem('drivesphere_notification_sound', val === 'off' ? 'false' : 'true');
                } catch {
                  // Ignore storage errors
                }
                if (val !== 'off') playNotificationSound('info', val);
              }}
              className="px-3 py-1.5 text-xs font-medium text-[#1F1F1F] bg-[#F8FAFD] border border-[#E1E3E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B57D0]/30"
              aria-label="Notification sound"
            >
              {NOTIFICATION_SOUND_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => playNotificationSound('info')}
              className="px-3 py-1.5 text-xs font-medium text-[#0B57D0] border border-[#747775]/40 hover:bg-[#F0F4F9] rounded-lg transition-colors"
            >
              Test
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E1E3E1] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#444746]">
            Refresh indexed metadata across all connected Google Drives
          </span>
          <button
            type="button"
            onClick={onSyncAll}
            disabled={!hasAccounts || syncingAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0B57D0] border border-[#747775]/40 hover:bg-[#F0F4F9] rounded-full disabled:opacity-45 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>{syncingAll ? 'Syncing...' : 'Sync All Drives'}</span>
          </button>
        </div>
          </section>
        )}

        {activeTab === 'security' && (
          <form
            onSubmit={handleSaveTimeout}
            className="rounded-2xl border border-[#E1E3E1] bg-white p-5 sm:p-6 space-y-5"
          >
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#E8F0FE] text-[#0B57D0] flex items-center justify-center shrink-0">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#1F1F1F]">Inactivity Timeout</h2>
            <p className="text-xs text-[#444746] mt-0.5">
              Automatically sign out of DriveSphere if there is no mouse, keyboard, or touch activity.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {TIMEOUT_PRESETS.map((preset) => {
            const active = !customMinutes.trim() && selectedTimeout === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  setSelectedTimeout(preset.value);
                  setCustomMinutes('');
                }}
                className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#C2E7FF] border-transparent text-[#001D35]'
                    : 'bg-[#F8FAFD] border-[#E1E3E1] text-[#444746] hover:bg-[#F0F4F9]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div>
          <label htmlFor="custom-timeout" className="block text-xs font-medium text-[#444746] mb-1.5">
            Or set custom timeout (1–240 minutes)
          </label>
          <input
            id="custom-timeout"
            type="number"
            min={1}
            max={240}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            placeholder="e.g. 10"
            className="w-full sm:w-48 h-10 px-3 text-sm bg-[#F8FAFD] border border-[#C4C7C5] rounded-lg text-[#1F1F1F] focus:outline-none focus:bg-white focus:border-[#0B57D0]"
          />
        </div>

        <div className="pt-2 border-t border-[#E1E3E1] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#444746]">
            Current:{' '}
            <strong className="text-[#1F1F1F]">
              {inactivityMinutes === 0 ? 'Disabled' : `${inactivityMinutes} minute(s)`}
            </strong>
          </span>
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full transition-colors"
          >
            Save Timeout
          </button>
        </div>
      </form>
        )}

        {activeTab === 'passcode' && (
          <form
            onSubmit={handleSavePasscode}
            className="rounded-2xl border border-[#E1E3E1] bg-white p-5 sm:p-6 space-y-4"
          >
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <KeyRound className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#1F1F1F]">Workspace Passcode</h2>
            <p className="text-xs text-[#444746] mt-0.5">
              {user?.hasPasscode
                ? 'Update your existing workspace security passcode.'
                : 'Set an additional workspace passcode stored with scrypt hashing.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {user?.hasPasscode && (
            <div>
              <label htmlFor="current-passcode" className="block text-xs font-medium text-[#444746] mb-1">
                Current Passcode
              </label>
              <input
                id="current-passcode"
                type="password"
                value={currentPasscode}
                onChange={(e) => setCurrentPasscode(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm bg-[#F8FAFD] border border-[#C4C7C5] rounded-lg text-[#1F1F1F] focus:outline-none focus:border-[#0B57D0]"
              />
            </div>
          )}
          <div>
            <label htmlFor="new-passcode" className="block text-xs font-medium text-[#444746] mb-1">
              New Passcode (min 6 chars)
            </label>
            <input
              id="new-passcode"
              type="password"
              minLength={6}
              maxLength={64}
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              required
              placeholder="Minimum 6 characters"
              className="w-full h-10 px-3 text-sm bg-[#F8FAFD] border border-[#C4C7C5] rounded-lg text-[#1F1F1F] focus:outline-none focus:border-[#0B57D0]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPasscode || newPasscode.length < 6}
            className="px-5 py-2 text-xs font-semibold text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full disabled:opacity-50 transition-colors"
          >
            {savingPasscode ? 'Saving...' : user?.hasPasscode ? 'Update Passcode' : 'Set Passcode'}
          </button>
        </div>
      </form>
        )}

        {activeTab === 'account' && (
          <div className="rounded-2xl border border-[#E1E3E1] bg-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#1F1F1F]">Active Session</h2>
                <p className="text-xs text-[#444746] mt-0.5">
                  Signed in as <strong className="text-[#1F1F1F]">{user?.email || 'Authenticated User'}</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#B3261E] bg-[#FCE8E6] hover:bg-[#F9DEDC] rounded-full transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out Now</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
