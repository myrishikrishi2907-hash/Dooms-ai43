import React, { useState } from 'react';
import {
  ArrowRight,
  MessageSquare,
  Image as ImageIcon,
  Hand,
  Images,
  Send,
} from 'lucide-react';
import type { AppView, Conversation, GalleryImage } from '../types/dooms';
import { DoomsLogo } from './DoomsLogo';

interface HomeViewProps {
  onStartChatWithPrompt: (prompt: string) => void;
  onNavigate: (view: AppView) => void;
  conversations: Conversation[];
  images: GalleryImage[];
  onSelectConversation: (id: string) => void;
  onOpenInStudio: (image: GalleryImage) => void;
}

const QUICK_PROMPTS = [
  'Explain quantum tunneling with a clear real-world analogy',
  'Write a TypeScript debounce hook with clean cleanup',
  'Design a 7-day product launch plan for an indie developer tool',
];

export const HomeView: React.FC<HomeViewProps> = ({
  onStartChatWithPrompt,
  onNavigate,
  conversations,
  images,
  onSelectConversation,
  onOpenInStudio,
}) => {
  const [prompt, setPrompt] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;
    onStartChatWithPrompt(trimmed);
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-5xl space-y-10">
        {/* Hero section */}
        <section className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-[#0D2119] p-6 sm:p-10 dooms-glow-ring">
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
            style={{ background: 'radial-gradient(circle, #34D399 0%, transparent 70%)' }}
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col gap-6">
            <div className="flex items-center gap-4">
              <DoomsLogo size={52} />
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#ECFDF5]">
                  DOOMS AI
                </h1>
                <p className="text-sm sm:text-base text-[#34D399] font-medium">
                  Your AI. Your Imagination. Your World.
                </p>
              </div>
            </div>

            <p className="max-w-2xl text-base text-[#C2DBD0] leading-relaxed">
              Converse with streaming Gemini intelligence, generate high-resolution artwork, store your creations locally in IndexedDB, and explore images inside a 2.5D Three.js &amp; MediaPipe Gesture Studio.
            </p>

            {/* Instant prompt bar */}
            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="home-quick-prompt" className="sr-only">
                Ask DOOMS AI anything
              </label>
              <input
                id="home-quick-prompt"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask DOOMS AI anything to start a conversation..."
                className="flex-1 rounded-xl border border-emerald-500/25 bg-[#07130F] px-4 py-3 text-sm sm:text-base text-[#ECFDF5] placeholder-[#6B9484] focus:border-[#34D399] focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
              />
              <button
                type="submit"
                disabled={!prompt.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#10B981] px-6 py-3 text-sm font-semibold text-[#04120D] transition-all hover:bg-[#34D399] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                <Send className="h-4 w-4" />
                <span>Start Chat</span>
              </button>
            </form>

            {/* Quick starter suggestions */}
            <div className="flex flex-wrap gap-2 pt-1">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => onStartChatWithPrompt(item)}
                  className="rounded-lg border border-emerald-500/20 bg-[#07130F]/80 px-3 py-2 text-left text-xs text-[#C2DBD0] transition-colors hover:border-[#34D399]/50 hover:text-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Core workspaces grid */}
        <section aria-labelledby="workspaces-heading">
          <h2 id="workspaces-heading" className="font-display text-xl font-semibold text-[#ECFDF5] mb-4">
            Workspaces
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="group flex flex-col justify-between rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-6 text-left transition-all hover:border-[#34D399]/50 hover:bg-[#102920] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="space-y-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-[#34D399]">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#ECFDF5]">
                  AI Chat
                </h3>
                <p className="text-sm text-[#9EC2B3] leading-relaxed">
                  Multi-turn streaming Gemini responses with Markdown, syntax-highlighted code blocks, regeneration, and local IndexedDB persistence.
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#34D399]">
                <span>Open Chat</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('image')}
              className="group flex flex-col justify-between rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-6 text-left transition-all hover:border-[#34D399]/50 hover:bg-[#102920] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="space-y-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-[#34D399]">
                  <ImageIcon className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#ECFDF5]">
                  Image Generator
                </h3>
                <p className="text-sm text-[#9EC2B3] leading-relaxed">
                  Generate artwork via Gemini image models, save directly to your local gallery, download PNGs, or launch any image into 3D Gesture Studio.
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#34D399]">
                <span>Create Images</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="group flex flex-col justify-between rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-6 text-left transition-all hover:border-[#34D399]/50 hover:bg-[#102920] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="space-y-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-[#34D399]">
                  <Hand className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#ECFDF5]">
                  3D Gesture Studio
                </h3>
                <p className="text-sm text-[#9EC2B3] leading-relaxed">
                  Real-time 2.5D Three.js depth parallax scene controlled by MediaPipe hand gestures or touchscreen drag, pinch, and rotation.
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#34D399]">
                <span>Launch Studio</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('gallery')}
              className="group flex flex-col justify-between rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-6 text-left transition-all hover:border-[#34D399]/50 hover:bg-[#102920] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="space-y-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-[#34D399]">
                  <Images className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#ECFDF5]">
                  Image Gallery
                </h3>
                <p className="text-sm text-[#9EC2B3] leading-relaxed">
                  Browse, download, manage, or import images stored privately in your browser&apos;s IndexedDB storage.
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#34D399]">
                <span>View Gallery ({images.length})</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          </div>
        </section>

        {/* Recent Activity if available */}
        {(conversations.length > 0 || images.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {conversations.length > 0 && (
              <div className="rounded-2xl border border-emerald-500/15 bg-[#0D2119] p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-base font-semibold text-[#ECFDF5]">
                    Recent Chats
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('history')}
                    className="text-xs font-medium text-[#34D399] hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="divide-y divide-emerald-500/10">
                  {conversations.slice(0, 4).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectConversation(c.id)}
                      className="flex w-full items-center justify-between py-3 text-left hover:text-[#34D399] transition-colors"
                    >
                      <span className="truncate text-sm font-medium text-[#ECFDF5] pr-4">
                        {c.title}
                      </span>
                      <span className="text-xs text-[#7DA898] tabular-nums shrink-0">
                        {c.messages.length} msgs
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {images.length > 0 && (
              <div className="rounded-2xl border border-emerald-500/15 bg-[#0D2119] p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-base font-semibold text-[#ECFDF5]">
                    Recent Studio Visuals
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('gallery')}
                    className="text-xs font-medium text-[#34D399] hover:underline"
                  >
                    Open gallery
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {images.slice(0, 3).map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => onOpenInStudio(img)}
                      className="group relative aspect-square overflow-hidden rounded-xl border border-emerald-500/20 bg-[#07130F]"
                      title={`Open "${img.prompt}" in 3D Gesture Studio`}
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.prompt}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
