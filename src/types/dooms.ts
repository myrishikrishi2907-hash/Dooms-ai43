export type AppView =
  | 'home'
  | 'chat'
  | 'history'
  | 'image'
  | 'gallery'
  | 'studio'
  | 'settings'
  | 'about';

export type ThinkingLevel = 'low' | 'medium' | 'high';
export type DoomsTheme = 'obsidian' | 'abyssal' | 'contrast';
export type AspectRatioOption = '1:1' | '16:9' | '4:3' | '3:4' | '9:16';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  model?: string;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface GalleryImage {
  id: string;
  prompt: string;
  dataUrl: string;
  aspectRatio: string;
  model: string;
  createdAt: number;
  source: 'generated' | 'uploaded';
}

export type ChatMode = 'fast' | 'balanced' | 'deep';

export interface DoomsSettings {
  theme: DoomsTheme;
  chatMode: ChatMode;
  thinkingLevel: ThinkingLevel;
  systemInstruction: string;
  streamResponses: boolean;
  compactMode: boolean;
  parallaxIntensity: number;
}

export const DEFAULT_SETTINGS: DoomsSettings = {
  theme: 'obsidian',
  chatMode: 'fast',
  thinkingLevel: 'low',
  systemInstruction:
    'You are DOOMS AI, an incisive, helpful, and futuristic AI assistant. Provide clear, well-structured answers using Markdown and syntax-tagged code blocks when helpful.',
  streamResponses: true,
  compactMode: false,
  parallaxIntensity: 1.0,
};

export interface StorageStats {
  conversationCount: number;
  messageCount: number;
  imageCount: number;
  estimatedBytes: number;
  quotaBytes: number | null;
}
