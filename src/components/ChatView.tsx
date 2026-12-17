import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Square,
  RotateCcw,
  Copy,
  Check,
  Pencil,
  Trash2,
  MessageSquarePlus,
  AlertCircle,
  Download,
} from 'lucide-react';
import type { ChatMessage, Conversation, DoomsSettings } from '../types/dooms';
import { MarkdownMessage } from './MarkdownMessage';
import { DoomsLogo } from './DoomsLogo';

interface ChatViewProps {
  conversation: Conversation;
  settings: DoomsSettings;
  pendingInitialPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onUpdateConversation: (updated: Conversation) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
}

const STARTER_SUGGESTIONS = [
  'Architect a scalable Node.js & React app with clean security boundaries',
  'Compare WebGL shaders vs CSS 3D transforms for interactive depth effects',
  'Help me brainstorm 5 futuristic product names and taglines',
  'Write a concise cheat sheet for IndexedDB transactions and cursors',
];

export const ChatView: React.FC<ChatViewProps> = ({
  conversation,
  settings,
  pendingInitialPrompt,
  onConsumePendingPrompt,
  onUpdateConversation,
  onNewChat,
  onDeleteConversation,
}) => {
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [awaitingFirstToken, setAwaitingFirstToken] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(conversation.title);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const conversationRef = useRef<Conversation>(conversation);
  conversationRef.current = conversation;

  // Sync draft title when switching chats
  useEffect(() => {
    setDraftTitle(conversation.title);
    setIsEditingTitle(false);
    setConfirmDelete(false);
  }, [conversation.id, conversation.title]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages, awaitingFirstToken]);

  // Handle pending prompt launched from HomeView
  useEffect(() => {
    if (pendingInitialPrompt && !isStreaming) {
      const promptText = pendingInitialPrompt;
      onConsumePendingPrompt();
      void sendMessagesPipeline(promptText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingInitialPrompt]);

  // Abort active stream if unmounting
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleStop = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
    setAwaitingFirstToken(false);
  };

  const sendMessagesPipeline = async (
    newPromptText?: string,
    baseMessagesOverride?: ChatMessage[]
  ) => {
    if (isStreaming) return;

    const current = conversationRef.current;
    const baseMessages = baseMessagesOverride ?? current.messages;

    let workingMessages = [...baseMessages];
    if (typeof newPromptText === 'string') {
      const trimmed = newPromptText.trim();
      if (!trimmed) return;
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: trimmed,
        createdAt: Date.now(),
      };
      workingMessages.push(userMsg);
    }

    const firstUserMsg = workingMessages.find((m) => m.role === 'user');
    const derivedTitle =
      current.title === 'New Chat' && firstUserMsg
        ? firstUserMsg.content.slice(0, 48) + (firstUserMsg.content.length > 48 ? '…' : '')
        : current.title;

    const assistantId = crypto.randomUUID();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      model: 'gemini-4-hydrogen',
    };

    const nextMessages = [...workingMessages, assistantPlaceholder];
    onUpdateConversation({
      ...current,
      title: derivedTitle,
      messages: nextMessages,
      updatedAt: Date.now(),
    });

    setIsStreaming(true);
    setAwaitingFirstToken(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Prepare payload excluding empty assistant placeholder and error messages
    const apiMessages = workingMessages
      .filter((m) => !m.error && m.content.trim().length > 0)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    let accumulated = '';
    let errorText = '';

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: apiMessages,
          systemInstruction: settings.systemInstruction,
          thinkingLevel: settings.thinkingLevel,
          chatMode: settings.chatMode,
        }),
      });

      if (!response.ok) {
        let serverError = `Request failed (${response.status})`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) serverError = errJson.error;
        } catch {
          // ignore JSON parse failure
        }
        throw new Error(serverError);
      }

      if (!response.body) {
        throw new Error('Server did not return a response stream.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith('data:')) continue;
          const jsonStr = trimmedLine.slice(5).trim();
          if (!jsonStr) continue;

          let parsed: { type?: string; text?: string; error?: string };
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (parsed.type === 'delta' && parsed.text) {
            setAwaitingFirstToken(false);
            accumulated += parsed.text;
            const latestConv = conversationRef.current;
            onUpdateConversation({
              ...latestConv,
              title: derivedTitle,
              messages: latestConv.messages.map((m) =>
                m.id === assistantId ? { ...m, content: accumulated } : m
              ),
              updatedAt: Date.now(),
            });
          } else if (parsed.type === 'error') {
            errorText = parsed.error || 'Gemini returned an error during streaming.';
          }
        }
      }

      if (errorText) {
        throw new Error(errorText);
      }

      if (!accumulated.trim()) {
        throw new Error('The model finished without returning text.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const latestConv = conversationRef.current;
        const partial = accumulated.trim();
        onUpdateConversation({
          ...latestConv,
          messages: partial
            ? latestConv.messages.map((m) =>
                m.id === assistantId ? { ...m, content: partial } : m
              )
            : latestConv.messages.filter((m) => m.id !== assistantId),
          updatedAt: Date.now(),
        });
      } else {
        const message = err instanceof Error ? err.message : 'Unable to reach DOOMS AI server.';
        const latestConv = conversationRef.current;
        onUpdateConversation({
          ...latestConv,
          title: derivedTitle,
          messages: latestConv.messages.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: accumulated,
                  error: message,
                }
              : m
          ),
          updatedAt: Date.now(),
        });
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setAwaitingFirstToken(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;
    const text = input;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    void sendMessagesPipeline(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isStreaming) {
        const text = input;
        setInput('');
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
        }
        void sendMessagesPipeline(text);
      }
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRegenerate = (assistantMsgIndex: number) => {
    if (isStreaming) return;
    const sliced = conversation.messages.slice(0, assistantMsgIndex);
    const hasUserBefore = sliced.some((m) => m.role === 'user');
    if (!hasUserBefore) return;
    void sendMessagesPipeline(undefined, sliced);
  };

  const handleSaveTitle = () => {
    const nextTitle = draftTitle.trim() || 'Untitled Chat';
    onUpdateConversation({
      ...conversation,
      title: nextTitle,
      updatedAt: Date.now(),
    });
    setIsEditingTitle(false);
  };

  const handleExportMarkdown = () => {
    const md = [
      `# ${conversation.title}`,
      '',
      ...conversation.messages.map(
        (m) => `### ${m.role === 'user' ? 'You' : 'DOOMS AI'}\n\n${m.content}\n`
      ),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${conversation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'dooms-chat'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const densityPadding = settings.compactMode ? 'py-3 px-4' : 'py-4 px-5';

  return (
    <div className="flex flex-1 flex-col h-full min-h-0">
      {/* Chat header bar */}
      <header className="flex items-center justify-between gap-4 border-b border-emerald-500/15 bg-[#0A1914]/90 px-4 sm:px-6 py-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isEditingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveTitle();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={handleSaveTitle}
                autoFocus
                maxLength={80}
                className="rounded-lg border border-emerald-500/40 bg-[#07130F] px-2.5 py-1 text-sm font-medium text-[#ECFDF5] focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </form>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display text-base sm:text-lg font-semibold text-[#ECFDF5] truncate">
                {conversation.title}
              </h1>
              <button
                type="button"
                onClick={() => setIsEditingTitle(true)}
                className="rounded-lg p-1.5 text-[#7DA898] hover:bg-emerald-500/10 hover:text-[#34D399] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                aria-label="Rename conversation"
                title="Rename conversation"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {conversation.messages.length > 0 && (
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#0D2119] px-3 py-1.5 text-xs font-medium text-[#C2DBD0] hover:border-[#34D399]/40 hover:text-[#ECFDF5] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              title="Export conversation as Markdown"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#0D2119] px-3 py-1.5 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399]/50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-[#34D399]" />
            <span>New Chat</span>
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onDeleteConversation(conversation.id)}
                className="rounded-lg bg-red-500/20 border border-red-400/40 px-2.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/30 whitespace-nowrap"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-2 py-1.5 text-xs text-[#94B8AA] hover:text-[#ECFDF5]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="rounded-lg p-2 text-[#7DA898] hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              aria-label="Delete conversation"
              title="Delete conversation"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto max-w-3xl space-y-5">
          {conversation.messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center space-y-6">
              <DoomsLogo size={56} />
              <div className="space-y-2 max-w-lg">
                <h2 className="font-display text-2xl font-semibold text-[#ECFDF5]">
                  What shall we build or explore?
                </h2>
                <p className="text-sm text-[#9EC2B3]">
                  Multi-turn memory is active and saved locally in IndexedDB. Ask a question or pick a prompt below.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl">
                {STARTER_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void sendMessagesPipeline(suggestion)}
                    className="rounded-xl border border-emerald-500/20 bg-[#0D2119] p-4 text-left text-sm text-[#C2DBD0] transition-colors hover:border-[#34D399]/50 hover:text-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            conversation.messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLast = idx === conversation.messages.length - 1;
              const showTypingWave =
                !isUser && isLast && awaitingFirstToken && !msg.content && !msg.error;

              return (
                <article
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`w-full max-w-[92%] sm:max-w-[85%] rounded-2xl ${densityPadding} ${
                      isUser
                        ? 'bg-[#123326] border border-emerald-500/30 text-[#ECFDF5]'
                        : 'bg-[#0D2119] border border-emerald-500/15 text-[#ECFDF5]'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-4 text-xs text-[#7DA898]">
                      <span className="font-medium text-[#34D399]">
                        {isUser ? 'You' : 'DOOMS AI'}
                      </span>
                      <span className="tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {showTypingWave ? (
                      <div
                        className="flex items-center gap-1.5 py-2"
                        aria-label="DOOMS AI is thinking"
                      >
                        <span
                          className="dooms-wave-bar h-3 w-1 rounded-full bg-[#34D399]"
                          style={{ animationDelay: '0ms' }}
                        />
                        <span
                          className="dooms-wave-bar h-4 w-1 rounded-full bg-[#10B981]"
                          style={{ animationDelay: '150ms' }}
                        />
                        <span
                          className="dooms-wave-bar h-3 w-1 rounded-full bg-[#34D399]"
                          style={{ animationDelay: '300ms' }}
                        />
                        <span className="ml-2 text-xs text-[#9EC2B3]">
                          Thinking…
                        </span>
                      </div>
                    ) : isUser ? (
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#ECFDF5]">
                        {msg.content}
                      </p>
                    ) : (
                      <>
                        {msg.content && <MarkdownMessage content={msg.content} />}
                        {isStreaming && isLast && msg.content && (
                          <span
                            className="ml-1 inline-block h-4 w-1.5 align-middle bg-[#34D399] animate-pulse"
                            aria-hidden="true"
                          />
                        )}
                      </>
                    )}

                    {msg.error && (
                      <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-950/40 p-3 text-xs text-red-200">
                        <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                        <span>{msg.error}</span>
                      </div>
                    )}
                  </div>

                  {/* Message Action Controls */}
                  {!showTypingWave && (msg.content || msg.error) && (
                    <div className="mt-1.5 flex items-center gap-2 px-1">
                      {msg.content && (
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#7DA898] hover:bg-emerald-500/10 hover:text-[#34D399] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#34D399]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}

                      {!isUser && !isStreaming && (
                        <button
                          type="button"
                          onClick={() => handleRegenerate(idx)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#7DA898] hover:bg-emerald-500/10 hover:text-[#34D399] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Regenerate</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-emerald-500/15 bg-[#0A1914]/95 px-4 py-3 sm:px-6 shrink-0">
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          <div className="flex items-end gap-2.5 rounded-2xl border border-emerald-500/25 bg-[#07130F] p-2.5 focus-within:border-[#34D399] focus-within:ring-2 focus-within:ring-emerald-400/20">
            <label htmlFor="chat-composer" className="sr-only">
              Message DOOMS AI
            </label>
            <textarea
              id="chat-composer"
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Message DOOMS AI… (Enter to send, Shift+Enter for new line)"
              maxLength={12000}
              className="max-h-[180px] min-h-[42px] flex-1 resize-none bg-transparent px-2 py-2 text-sm sm:text-[15px] text-[#ECFDF5] placeholder-[#6B9484] focus:outline-none"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-red-500/20 border border-red-400/40 px-4 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/30 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#10B981] px-4 text-sm font-semibold text-[#04120D] transition-all hover:bg-[#34D399] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
