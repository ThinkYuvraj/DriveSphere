import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Volume2, VolumeX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export type NotificationSoundPreset = 'chime' | 'bell' | 'pop' | 'ping' | 'off';

export const NOTIFICATION_SOUND_PRESETS: { value: NotificationSoundPreset; label: string }[] = [
  { value: 'chime', label: 'Chime (Default)' },
  { value: 'bell', label: 'Soft Bell' },
  { value: 'pop', label: 'Pop' },
  { value: 'ping', label: 'Digital Ping' },
  { value: 'off', label: 'Muted (Off)' },
];

const SOUND_STORAGE_KEY = 'drivesphere_notification_sound';
export const SOUND_PRESET_KEY = 'drivesphere_notification_sound_preset';

export function getSavedSoundPreset(): NotificationSoundPreset {
  try {
    const saved = localStorage.getItem(SOUND_PRESET_KEY) as NotificationSoundPreset | null;
    if (saved && NOTIFICATION_SOUND_PRESETS.some((p) => p.value === saved)) {
      return saved;
    }
    return localStorage.getItem(SOUND_STORAGE_KEY) === 'false' ? 'off' : 'chime';
  } catch {
    return 'chime';
  }
}

export function playNotificationSound(type: ToastItem['type'], presetOverride?: NotificationSoundPreset) {
  try {
    const preset = presetOverride ?? getSavedSoundPreset();
    if (preset === 'off') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;

    if (preset === 'bell') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(type === 'error' ? 392 : 784, now);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (preset === 'pop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(type === 'error' ? 280 : 520, now);
      osc.frequency.exponentialRampToValueAtTime(type === 'error' ? 180 : 900, now + 0.08);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (preset === 'ping') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(type === 'error' ? 500 : 1046.5, now);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(type === 'error' ? 440 : 660, now);
      osc.frequency.exponentialRampToValueAtTime(type === 'error' ? 330 : 880, now + 0.12);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  } catch {
    // Ignore audio context errors (e.g. autoplay policy before user gesture)
  }
}

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToasterProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export const Toaster: React.FC<ToasterProps> = ({ toasts, onDismiss }) => {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SOUND_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const seenIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const newToasts = toasts.filter((t) => !seenIdsRef.current.has(t.id));
    if (newToasts.length > 0) {
      newToasts.forEach((t) => seenIdsRef.current.add(t.id));
      if (soundEnabled) {
        playNotificationSound(newToasts[newToasts.length - 1].type);
      }
    }
  }, [toasts, soundEnabled]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed top-4 right-0 lg:right-5 z-[100] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isSuccess = toast.type === 'success';
          const isError = toast.type === 'error';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              role="status"
              className={`pointer-events-auto rounded-xl px-4 py-3 shadow-[0_4px_16px_rgba(0,0,0,0.16)] border flex items-start gap-3 text-sm ${
                isError
                  ? 'bg-[#FCE8E6] border-[#F2B8B5] text-[#8C1D18]'
                  : isSuccess
                  ? 'bg-[#1F1F1F] border-[#303134] text-white'
                  : 'bg-[#E8F0FE] border-[#C2E7FF] text-[#001D35]'
              }`}
            >
              <span className="shrink-0 mt-0.5">
                {isError ? (
                  <AlertCircle className="h-4 w-4 text-[#B3261E]" />
                ) : isSuccess ? (
                  <CheckCircle2 className="h-4 w-4 text-[#34A853]" />
                ) : (
                  <Info className="h-4 w-4 text-[#0B57D0]" />
                )}
              </span>

              <span className="flex-1 min-w-0 break-words text-[13px] font-medium leading-snug">
                {toast.text}
              </span>

              <button
                type="button"
                onClick={toggleSound}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-md shrink-0"
                aria-label={soundEnabled ? 'Mute notification sound' : 'Enable notification sound'}
                title={soundEnabled ? 'Mute notification sound' : 'Enable notification sound'}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className={`shrink-0 p-0.5 rounded-full transition-colors ${
                  isSuccess
                    ? 'text-white/70 hover:text-white hover:bg-white/10'
                    : 'text-[#444746] hover:text-[#1F1F1F] hover:bg-black/5'
                }`}
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
