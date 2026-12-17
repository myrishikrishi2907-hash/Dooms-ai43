import React, { useEffect, useState } from 'react';
import { Trash2, RotateCcw, Database, Palette, Sliders } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type ChatMode,
  type DoomsSettings,
  type DoomsTheme,
  type StorageStats,
} from '../types/dooms';
import { getStorageStats } from '../lib/db';

interface SettingsViewProps {
  settings: DoomsSettings;
  onUpdateSettings: (next: DoomsSettings) => Promise<void>;
  onClearConversations: () => Promise<void>;
  onClearImages: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onClearConversations,
  onClearImages,
}) => {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [confirmClearImages, setConfirmClearImages] = useState(false);

  const refreshStats = async () => {
    const s = await getStorageStats();
    setStats(s);
  };

  useEffect(() => {
    void refreshStats();
  }, []);

  const updateField = <K extends keyof DoomsSettings>(key: K, value: DoomsSettings[K]) => {
    void onUpdateSettings({ ...settings, [key]: value });
  };

  const handleChatModeChange = (mode: ChatMode) => {
    const thinkingLevel = mode === 'deep' ? 'high' : mode === 'balanced' ? 'medium' : 'low';
    void onUpdateSettings({ ...settings, chatMode: mode, thinkingLevel });
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#ECFDF5]">
            Settings
          </h1>
          <p className="text-sm text-[#9EC2B3]">
            Customize appearance, chat behavior, and inspect local IndexedDB storage. API keys are managed securely on the server.
          </p>
        </div>

        {/* Theme Settings */}
        <section className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Palette className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
              Theme &amp; Surface
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'obsidian', name: 'Obsidian Emerald', desc: 'Signature #07130F canvas' },
                { id: 'abyssal', name: 'Abyssal Forest', desc: 'Deeper #040B09 contrast' },
                { id: 'contrast', name: 'High Contrast', desc: 'Crisper panel borders' },
              ] as Array<{ id: DoomsTheme; name: string; desc: string }>
            ).map((opt) => {
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateField('theme', opt.id)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-[#34D399] bg-emerald-500/15 text-[#ECFDF5]'
                      : 'border-emerald-500/18 bg-[#07130F] text-[#C2DBD0] hover:border-emerald-500/40'
                  }`}
                >
                  <div className="text-sm font-semibold">{opt.name}</div>
                  <div className="mt-1 text-xs text-[#7DA898]">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Chat Preferences */}
        <section className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
              Chat &amp; Studio Preferences
            </h2>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-[#ECFDF5]">
              Response Speed &amp; Reasoning
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'fast', title: 'Fast (~1–2s)', desc: 'Low-latency Gemini Flash Lite' },
                  { id: 'balanced', title: 'Balanced', desc: 'Gemini 4 Hydrogen with fast fallback' },
                  { id: 'deep', title: 'Deep Reasoning', desc: 'Extended thinking for complex tasks' },
                ] as Array<{ id: ChatMode; title: string; desc: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChatModeChange(opt.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    settings.chatMode === opt.id
                      ? 'border-[#34D399] bg-emerald-500/15 text-[#ECFDF5]'
                      : 'border-emerald-500/18 bg-[#07130F] text-[#C2DBD0] hover:border-emerald-500/40'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#7DA898]">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-emerald-500/10 pt-4">
            <div>
              <div className="text-sm font-medium text-[#ECFDF5]">Compact Message Density</div>
              <div className="text-xs text-[#7DA898]">Reduce padding inside chat bubbles</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.compactMode}
              onClick={() => updateField('compactMode', !settings.compactMode)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
                settings.compactMode
                  ? 'border-[#34D399] bg-[#10B981]'
                  : 'border-emerald-500/30 bg-[#07130F]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-[#ECFDF5] transition-transform ${
                  settings.compactMode ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="space-y-2 border-t border-emerald-500/10 pt-4">
            <div className="flex items-center justify-between">
              <label htmlFor="parallax-range" className="text-sm font-medium text-[#ECFDF5]">
                3D Studio Parallax Strength
              </label>
              <span className="font-mono-code text-xs text-[#34D399] tabular-nums">
                {settings.parallaxIntensity.toFixed(1)}x
              </span>
            </div>
            <input
              id="parallax-range"
              type="range"
              min="0.4"
              max="2.0"
              step="0.1"
              value={settings.parallaxIntensity}
              onChange={(e) => updateField('parallaxIntensity', Number(e.target.value))}
              className="w-full accent-[#10B981]"
            />
          </div>

          <div className="space-y-2 border-t border-emerald-500/10 pt-4">
            <div className="flex items-center justify-between">
              <label htmlFor="system-instruction" className="text-sm font-medium text-[#ECFDF5]">
                System Instruction
              </label>
              <button
                type="button"
                onClick={() => updateField('systemInstruction', DEFAULT_SETTINGS.systemInstruction)}
                className="inline-flex items-center gap-1 text-xs text-[#34D399] hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset default</span>
              </button>
            </div>
            <textarea
              id="system-instruction"
              rows={3}
              maxLength={2000}
              value={settings.systemInstruction}
              onChange={(e) => updateField('systemInstruction', e.target.value)}
              className="w-full rounded-xl border border-emerald-500/25 bg-[#07130F] p-3 text-sm text-[#ECFDF5] focus:border-[#34D399] focus:outline-none"
            />
          </div>
        </section>

        {/* Storage Information */}
        <section className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
              Local IndexedDB Storage
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-emerald-500/15 bg-[#07130F] p-3.5">
              <div className="text-xs text-[#7DA898]">Conversations</div>
              <div className="mt-1 font-display text-xl font-semibold text-[#ECFDF5] tabular-nums">
                {stats ? stats.conversationCount : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/15 bg-[#07130F] p-3.5">
              <div className="text-xs text-[#7DA898]">Messages</div>
              <div className="mt-1 font-display text-xl font-semibold text-[#ECFDF5] tabular-nums">
                {stats ? stats.messageCount : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/15 bg-[#07130F] p-3.5">
              <div className="text-xs text-[#7DA898]">Saved Images</div>
              <div className="mt-1 font-display text-xl font-semibold text-[#ECFDF5] tabular-nums">
                {stats ? stats.imageCount : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/15 bg-[#07130F] p-3.5">
              <div className="text-xs text-[#7DA898]">Storage Used</div>
              <div className="mt-1 font-display text-xl font-semibold text-[#34D399] tabular-nums">
                {stats ? formatBytes(stats.estimatedBytes) : '—'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2 border-t border-emerald-500/10">
            {confirmClearChats ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onClearConversations();
                    setConfirmClearChats(false);
                    await refreshStats();
                  }}
                  className="rounded-xl bg-red-500/20 border border-red-400/40 px-3.5 py-2 text-xs font-semibold text-red-200"
                >
                  Confirm Clear All Chats
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearChats(false)}
                  className="text-xs text-[#94B8AA] px-2 py-2"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearChats(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-400/30 bg-[#07130F] px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Chat History</span>
              </button>
            )}

            {confirmClearImages ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onClearImages();
                    setConfirmClearImages(false);
                    await refreshStats();
                  }}
                  className="rounded-xl bg-red-500/20 border border-red-400/40 px-3.5 py-2 text-xs font-semibold text-red-200"
                >
                  Confirm Clear Gallery
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearImages(false)}
                  className="text-xs text-[#94B8AA] px-2 py-2"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearImages(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-400/30 bg-[#07130F] px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Image Gallery</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
