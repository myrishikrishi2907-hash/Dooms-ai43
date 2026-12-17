import React from 'react';
import {
  Home,
  MessageSquarePlus,
  History,
  Image as ImageIcon,
  Images,
  Hand,
  Settings,
  Info,
  X,
  MessageSquare,
} from 'lucide-react';
import type { AppView, Conversation } from '../types/dooms';
import { DoomsLogo } from './DoomsLogo';

interface SidebarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onNewChat: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'history', label: 'Chat History', icon: History },
  { id: 'image', label: 'Image Generator', icon: ImageIcon },
  { id: 'gallery', label: 'Gallery', icon: Images },
  { id: 'studio', label: '3D Gesture Studio', icon: Hand },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  onNewChat,
  conversations,
  activeConversationId,
  onSelectConversation,
  isOpenMobile,
  onCloseMobile,
}) => {
  const recentChats = conversations.slice(0, 6);

  const navContent = (
    <div className="flex h-full flex-col bg-[#0A1914] border-r border-emerald-500/15 text-[#ECFDF5]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-emerald-500/15">
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
        >
          <DoomsLogo size={32} />
          <span className="font-display text-lg font-bold tracking-tight text-[#ECFDF5] whitespace-nowrap">
            DOOMS AI
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-2 text-[#94B8AA] hover:bg-emerald-500/10 hover:text-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary New Chat button */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#04120D] transition-all duration-150 hover:bg-[#34D399] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] whitespace-nowrap shrink-0 shadow-[0_0_24px_-6px_rgba(16,185,129,0.55)]"
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Primary navigation links */}
      <nav aria-label="Primary navigation" className="px-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                isActive
                  ? 'bg-[#0D2119] text-[#34D399] border border-emerald-500/30'
                  : 'text-[#C2DBD0] hover:bg-[#0D2119]/70 hover:text-[#ECFDF5] border border-transparent'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#34D399]' : 'text-[#7DA898]'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Recent Conversations */}
      <div className="mt-5 flex-1 overflow-y-auto px-3 pb-4 border-t border-emerald-500/12 pt-4">
        <div className="px-2 pb-2 text-xs font-medium text-[#7DA898]">
          Recent Conversations
        </div>
        {recentChats.length === 0 ? (
          <p className="px-2 py-2 text-xs text-[#6B9484]">
            No conversations saved yet.
          </p>
        ) : (
          <div className="space-y-1">
            {recentChats.map((conv) => {
              const selected = activeView === 'chat' && conv.id === activeConversationId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    selected
                      ? 'bg-emerald-500/15 text-[#ECFDF5] border border-emerald-500/30'
                      : 'text-[#9EC2B3] hover:bg-[#0D2119] hover:text-[#ECFDF5] border border-transparent'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span className="truncate">{conv.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer tagline */}
      <div className="border-t border-emerald-500/12 px-4 py-3 text-xs text-[#7DA898]">
        Your AI. Your Imagination. Your World.
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-full">
        {navContent}
      </aside>

      {/* Mobile & Tablet slide-over drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
