import React, { useMemo, useState } from 'react';
import {
  Search,
  MessageSquare,
  Pencil,
  Trash2,
  Check,
  X,
  MessageSquarePlus,
} from 'lucide-react';
import type { Conversation } from '../types/dooms';

interface HistoryViewProps {
  conversations: Conversation[];
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onDeleteConversation: (id: string) => void;
  onNewChat: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  conversations,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onNewChat,
}) => {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, query]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#ECFDF5]">
              Chat History
            </h1>
            <p className="text-sm text-[#9EC2B3]">
              Search, rename, resume, or remove conversations stored locally in IndexedDB.
            </p>
          </div>
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#04120D] hover:bg-[#34D399] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Search box */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7DA898]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations by title or message text…"
            aria-label="Search chat history"
            className="w-full rounded-xl border border-emerald-500/20 bg-[#0D2119] py-3 pl-10 pr-4 text-sm text-[#ECFDF5] placeholder-[#6B9484] focus:border-[#34D399] focus:outline-none focus:ring-2 focus:ring-emerald-400/25"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-emerald-500/15 bg-[#0D2119] p-10 text-center space-y-3">
            <MessageSquare className="mx-auto h-8 w-8 text-[#10B981]" />
            <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
              {conversations.length === 0 ? 'No saved conversations' : 'No matching chats'}
            </h2>
            <p className="text-sm text-[#9EC2B3]">
              {conversations.length === 0
                ? 'Start a new conversation with DOOMS AI and it will appear here automatically.'
                : 'Try adjusting your search keywords.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((conv) => {
              const lastMsg = conv.messages[conv.messages.length - 1];
              const isEditing = editingId === conv.id;
              const isDeleting = confirmDeleteId === conv.id;

              return (
                <div
                  key={conv.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-4 transition-colors hover:border-emerald-500/35"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onRenameConversation(conv.id, draftTitle.trim() || 'Untitled Chat');
                          setEditingId(null);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          autoFocus
                          maxLength={80}
                          className="w-full max-w-md rounded-lg border border-emerald-500/40 bg-[#07130F] px-3 py-1.5 text-sm text-[#ECFDF5] focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        />
                        <button
                          type="submit"
                          className="rounded-lg p-1.5 text-[#34D399] hover:bg-emerald-500/15"
                          aria-label="Save title"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg p-1.5 text-[#94B8AA] hover:bg-emerald-500/10"
                          aria-label="Cancel rename"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv.id)}
                        className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded"
                      >
                        <h3 className="font-display text-base font-semibold text-[#ECFDF5] hover:text-[#34D399] truncate">
                          {conv.title}
                        </h3>
                      </button>
                    )}

                    {lastMsg && (
                      <p className="truncate text-xs text-[#9EC2B3]">
                        {lastMsg.content}
                      </p>
                    )}

                    <div className="flex items-center gap-2 text-xs text-[#7DA898] tabular-nums">
                      <span>{conv.messages.length} messages</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(conv.updatedAt).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectConversation(conv.id)}
                      className="rounded-xl border border-emerald-500/25 bg-[#07130F] px-3.5 py-2 text-xs font-medium text-[#34D399] hover:border-[#34D399] whitespace-nowrap"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(conv.id);
                        setDraftTitle(conv.title);
                      }}
                      className="rounded-xl p-2 text-[#9EC2B3] hover:bg-emerald-500/15 hover:text-[#ECFDF5]"
                      aria-label={`Rename ${conv.title}`}
                      title="Rename"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {isDeleting ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteConversation(conv.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-red-500/20 border border-red-400/40 px-2.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/30"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1.5 text-xs text-[#94B8AA]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(conv.id)}
                        className="rounded-xl p-2 text-[#9EC2B3] hover:bg-red-500/15 hover:text-red-300"
                        aria-label={`Delete ${conv.title}`}
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
