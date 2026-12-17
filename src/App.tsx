import React, { useCallback, useEffect, useState } from 'react';
import { Menu, MessageSquarePlus } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AppView,
  type Conversation,
  type DoomsSettings,
  type GalleryImage,
} from './types/dooms';
import {
  clearAllConversations,
  clearAllImages,
  deleteConversation,
  deleteImage,
  getAllConversations,
  getAllImages,
  getSettings,
  saveConversation,
  saveImage,
  saveSettings,
} from './lib/db';
import { Sidebar } from './components/Sidebar';
import { DoomsLogo } from './components/DoomsLogo';
import { HomeView } from './components/HomeView';
import { ChatView } from './components/ChatView';
import { HistoryView } from './components/HistoryView';
import { ImageGeneratorView } from './components/ImageGeneratorView';
import { GalleryView } from './components/GalleryView';
import { GestureStudioView } from './components/GestureStudioView';
import { SettingsView } from './components/SettingsView';
import { AboutView } from './components/AboutView';

function createEmptyConversation(): Conversation {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: 'New Chat',
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [previousView, setPreviousView] = useState<AppView>('chat');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [studioImage, setStudioImage] = useState<GalleryImage | null>(null);
  const [studioInitialMode, setStudioInitialMode] = useState<'object' | 'image'>('object');
  const [settings, setSettings] = useState<DoomsSettings>(DEFAULT_SETTINGS);
  const [pendingInitialPrompt, setPendingInitialPrompt] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  // Hydrate conversations, images, and settings from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [loadedConvs, loadedImages, loadedSettings] = await Promise.all([
          getAllConversations(),
          getAllImages(),
          getSettings(),
        ]);
        if (!active) return;

        setConversations(loadedConvs);
        if (loadedConvs.length > 0) {
          setActiveConversationId(loadedConvs[0].id);
        }
        setImages(loadedImages);
        if (loadedImages.length > 0) {
          setStudioImage(loadedImages[0]);
        }
        setSettings(loadedSettings);
      } catch {
        // Fallback to clean empty state if IndexedDB blocked
      } finally {
        if (active) setIsHydrated(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Apply theme attribute to root html element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const navigateTo = useCallback(
    (nextView: AppView) => {
      if (nextView === 'studio' && activeView !== 'studio') {
        setPreviousView(activeView);
        setStudioInitialMode('object');
      }
      if (nextView === 'chat' && !activeConversationId) {
        const fresh = createEmptyConversation();
        setConversations((prev) => [fresh, ...prev]);
        setActiveConversationId(fresh.id);
        void saveConversation(fresh).catch(() => undefined);
      }
      setActiveView(nextView);
    },
    [activeView, activeConversationId]
  );

  const handleNewChat = useCallback(() => {
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConversationId(fresh.id);
    void saveConversation(fresh).catch(() => undefined);
    setActiveView('chat');
  }, []);

  const handleStartChatWithPrompt = useCallback((promptText: string) => {
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConversationId(fresh.id);
    void saveConversation(fresh).catch(() => undefined);
    setPendingInitialPrompt(promptText);
    setActiveView('chat');
  }, []);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
    setActiveView('chat');
  }, []);

  const handleUpdateConversation = useCallback((updated: Conversation) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      const next = exists
        ? prev.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    void saveConversation(updated).catch(() => undefined);
  }, []);

  const handleRenameConversation = useCallback(
    (id: string, newTitle: string) => {
      setConversations((prev) => {
        const target = prev.find((c) => c.id === id);
        if (!target) return prev;
        const updated = { ...target, title: newTitle, updatedAt: Date.now() };
        void saveConversation(updated).catch(() => undefined);
        return prev.map((c) => (c.id === id ? updated : c));
      });
    },
    []
  );

  const handleDeleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (activeConversationId === id) {
          setActiveConversationId(remaining[0]?.id ?? null);
          if (remaining.length === 0 && activeView === 'chat') {
            setActiveView('home');
          }
        }
        return remaining;
      });
      void deleteConversation(id).catch(() => undefined);
    },
    [activeConversationId, activeView]
  );

  const handleSaveImage = useCallback(async (img: GalleryImage) => {
    setImages((prev) => [img, ...prev]);
    await saveImage(img);
  }, []);

  const handleDeleteImage = useCallback(async (id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
    setStudioImage((current) => (current?.id === id ? null : current));
    await deleteImage(id);
  }, []);

  const handleOpenInStudio = useCallback(
    (img: GalleryImage) => {
      if (activeView !== 'studio') {
        setPreviousView(activeView);
      }
      setStudioInitialMode('image');
      setStudioImage(img);
      setActiveView('studio');
    },
    [activeView]
  );

  const handleUpdateSettings = useCallback(async (next: DoomsSettings) => {
    setSettings(next);
    await saveSettings(next);
  }, []);

  const handleClearConversations = useCallback(async () => {
    setConversations([]);
    setActiveConversationId(null);
    await clearAllConversations();
  }, []);

  const handleClearImages = useCallback(async () => {
    setImages([]);
    setStudioImage(null);
    await clearAllImages();
  }, []);

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  if (!isHydrated) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#07130F] text-[#ECFDF5]">
        <div className="flex flex-col items-center gap-3">
          <DoomsLogo size={48} />
          <p className="font-display text-sm text-[#9EC2B3]">Loading DOOMS AI…</p>
        </div>
      </div>
    );
  }

  // Full-screen 3D Gesture Studio mode
  if (activeView === 'studio') {
    return (
      <main className="h-dvh w-screen overflow-hidden bg-[#07130F]">
        <GestureStudioView
          initialMode={studioInitialMode}
          selectedImage={studioImage}
          galleryImages={images}
          parallaxIntensity={settings.parallaxIntensity}
          onSelectImage={(img) => setStudioImage(img)}
          onSaveUploadedImage={handleSaveImage}
          onBack={() => setActiveView(previousView === 'studio' ? 'home' : previousView)}
        />
      </main>
    );
  }

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[var(--dooms-bg)] text-[#ECFDF5]">
      <Sidebar
        activeView={activeView}
        onNavigate={navigateTo}
        onNewChat={handleNewChat}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Mobile & Tablet Top Bar (< 1024px) */}
        <header className="flex lg:hidden items-center justify-between gap-4 border-b border-emerald-500/15 bg-[#0A1914] px-4 py-2.5 h-14 shrink-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#ECFDF5] hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <DoomsLogo size={26} />
            <span className="font-display text-base font-bold tracking-tight text-[#ECFDF5]">
              DOOMS AI
            </span>
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-[#04120D] hover:bg-[#34D399] whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>New</span>
          </button>
        </header>

        {/* Active Page Viewport */}
        <main className="flex flex-1 flex-col min-h-0 overflow-hidden">
          {activeView === 'home' && (
            <HomeView
              onStartChatWithPrompt={handleStartChatWithPrompt}
              onNavigate={navigateTo}
              conversations={conversations}
              images={images}
              onSelectConversation={handleSelectConversation}
              onOpenInStudio={handleOpenInStudio}
            />
          )}

          {activeView === 'chat' && activeConversation && (
            <ChatView
              conversation={activeConversation}
              settings={settings}
              pendingInitialPrompt={pendingInitialPrompt}
              onConsumePendingPrompt={() => setPendingInitialPrompt(null)}
              onUpdateConversation={handleUpdateConversation}
              onNewChat={handleNewChat}
              onDeleteConversation={handleDeleteConversation}
            />
          )}

          {activeView === 'history' && (
            <HistoryView
              conversations={conversations}
              onSelectConversation={handleSelectConversation}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={handleDeleteConversation}
              onNewChat={handleNewChat}
            />
          )}

          {activeView === 'image' && (
            <ImageGeneratorView
              recentImages={images}
              onSaveGeneratedImage={handleSaveImage}
              onOpenInStudio={handleOpenInStudio}
              onOpenGallery={() => navigateTo('gallery')}
            />
          )}

          {activeView === 'gallery' && (
            <GalleryView
              images={images}
              onSaveUploadedImage={handleSaveImage}
              onDeleteImage={handleDeleteImage}
              onOpenInStudio={handleOpenInStudio}
              onGoToGenerator={() => navigateTo('image')}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onClearConversations={handleClearConversations}
              onClearImages={handleClearImages}
            />
          )}

          {activeView === 'about' && <AboutView />}
        </main>

        <footer className="shrink-0 border-t border-emerald-500/15 bg-[#07130F] px-4 py-1.5 text-center text-xs text-[#8FB8A8]">
          made by rishankh .c
        </footer>
      </div>
    </div>
  );
}
