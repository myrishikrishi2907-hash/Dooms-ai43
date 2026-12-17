import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import http from 'http';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Allowed models and limits
const CHAT_MODEL = 'gemini-4-hydrogen';
const FAST_CHAT_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-3',
]);
const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '16:9', '4:3', '3:4', '9:16']);
const ALLOWED_THINKING_LEVELS = new Set(['low', 'medium', 'high']);

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 12000;
const MAX_TOTAL_CHAT_CHARS = 60000;
const MAX_PROMPT_CHARS = 1500;
const MAX_SYSTEM_INSTRUCTION_CHARS = 2000;

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface RateBucket {
  timestamps: number[];
}

// In-memory sliding-window rate limiter
function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, bucket] of buckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        buckets.delete(key);
      }
    }
  }, windowMs);
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';

    const now = Date.now();
    const cutoff = now - windowMs;
    const bucket = buckets.get(ip) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded. Please wait ${retryAfterSec}s before trying again.`,
        code: 'RATE_LIMITED',
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(ip, bucket);
    next();
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiError(err: unknown): { status: number; message: string; code: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  // Strip any accidental key-like patterns just in case
  const safeMessage = rawMessage.replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED]');

  const lower = safeMessage.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message:
        'The configured Gemini API key is invalid. Please check your key in the Settings > Secrets panel.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('billing')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message:
        'This model requires an API key with billing enabled or higher permissions. Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini API quota exceeded or paid tier required for this model. You can select a billing-enabled API key in Settings > Secrets or retry shortly.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The requested Gemini model endpoint could not be found.',
    };
  }
  if (lower.includes('safety') || lower.includes('blocked')) {
    return {
      status: 400,
      code: 'CONTENT_BLOCKED',
      message: 'The request was blocked by safety filters. Please rephrase your prompt.',
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: safeMessage || 'An unexpected error occurred while communicating with Gemini.',
  };
}

function validateMessages(raw: unknown): { ok: true; messages: ChatMessageInput[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'Messages must be a non-empty array.' };
  }
  if (raw.length > MAX_MESSAGES) {
    return { ok: false, error: `Conversation history exceeds the maximum of ${MAX_MESSAGES} messages.` };
  }

  let totalChars = 0;
  const cleaned: ChatMessageInput[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Each message must be an object.' };
    }
    const candidate = item as Record<string, unknown>;
    if (candidate.role !== 'user' && candidate.role !== 'assistant') {
      return { ok: false, error: 'Message role must be "user" or "assistant".' };
    }
    if (typeof candidate.content !== 'string') {
      return { ok: false, error: 'Message content must be a string.' };
    }
    const text = candidate.content.trim();
    if (!text) {
      return { ok: false, error: 'Message content cannot be empty.' };
    }
    if (text.length > MAX_MESSAGE_CHARS) {
      return { ok: false, error: `A single message cannot exceed ${MAX_MESSAGE_CHARS} characters.` };
    }
    totalChars += text.length;
    if (totalChars > MAX_TOTAL_CHAT_CHARS) {
      return { ok: false, error: `Total conversation size exceeds ${MAX_TOTAL_CHAT_CHARS} characters.` };
    }
    cleaned.push({ role: candidate.role, content: text });
  }

  if (cleaned[cleaned.length - 1]?.role !== 'user') {
    return { ok: false, error: 'The latest message in the conversation must be from the user.' };
  }

  return { ok: true, messages: cleaned };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (keep iframe embeddable in AI Studio)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  const chatLimiter = createRateLimiter(30, 60_000);
  const imageLimiter = createRateLimiter(10, 60_000);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'DOOMS AI',
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      models: {
        chat: CHAT_MODEL,
        image: 'gemini-3.1-flash-lite-image',
      },
    });
  });

  // Streaming multi-turn chat endpoint
  app.post('/api/chat', chatLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Server Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const validation = validateMessages(body.messages);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error, code: 'INVALID_INPUT' });
      return;
    }

    let systemInstruction =
      'You are DOOMS AI, an incisive, helpful, and futuristic AI assistant. Provide clear, well-structured answers using Markdown and syntax-tagged code blocks when helpful.';
    if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
      if (body.systemInstruction.trim().length > MAX_SYSTEM_INSTRUCTION_CHARS) {
        res.status(400).json({
          error: `System instruction cannot exceed ${MAX_SYSTEM_INSTRUCTION_CHARS} characters.`,
          code: 'INVALID_INPUT',
        });
        return;
      }
      systemInstruction = body.systemInstruction.trim();
    }

    const chatMode =
      body.chatMode === 'balanced' || body.chatMode === 'deep' || body.chatMode === 'fast'
        ? body.chatMode
        : 'fast';

    const thinkingLevel =
      chatMode === 'deep'
        ? 'high'
        : typeof body.thinkingLevel === 'string' && ALLOWED_THINKING_LEVELS.has(body.thinkingLevel)
          ? (body.thinkingLevel as 'low' | 'medium' | 'high')
          : 'low';

    const messages = validation.messages;
    const interactionInput =
      messages.length === 1
        ? messages[0].content
        : messages.map((msg) =>
            msg.role === 'user'
              ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: msg.content }] }
              : { type: 'model_output' as const, content: [{ type: 'text' as const, text: msg.content }] }
          );

    // Setup SSE headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientAborted = false;
    let activeUpstreamController: AbortController | null = null;
    res.on('close', () => {
      if (!res.writableFinished) {
        clientAborted = true;
        activeUpstreamController?.abort();
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!clientAborted && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    // Immediate SSE comment flush + keepalive while upstream thinks
    res.write(': connected\n\n');
    const keepalive = setInterval(() => {
      if (!clientAborted && !res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 10_000);

    const streamModel = async (
      modelName: string,
      useThinkingLevel: boolean,
      firstEventTimeoutMs: number | null
    ): Promise<{ emittedText: boolean; transientUnavailable: boolean; interactionId: string }> => {
      const controller = new AbortController();
      activeUpstreamController = controller;
      let timedOutBeforeFirstEvent = false;
      let receivedAnyEvent = false;

      const timeoutTimer =
        firstEventTimeoutMs !== null
          ? setTimeout(() => {
              if (!receivedAnyEvent) {
                timedOutBeforeFirstEvent = true;
                controller.abort();
              }
            }, firstEventTimeoutMs)
          : null;

      let emittedText = false;
      let interactionId = '';

      try {
        const stream = await ai.interactions.create(
          {
            model: modelName,
            input: interactionInput,
            system_instruction: systemInstruction,
            ...(useThinkingLevel
              ? { generation_config: { thinking_level: thinkingLevel } }
              : {}),
            stream: true,
            store: false,
          },
          { signal: controller.signal }
        );

        for await (const rawEvent of stream) {
          receivedAnyEvent = true;
          if (timeoutTimer) clearTimeout(timeoutTimer);

          if (clientAborted) {
            break;
          }
          const event = rawEvent as unknown as {
            event_type?: string;
            interaction?: { id?: string };
            delta?: { type?: string; text?: string };
            error?: { message?: string; code?: string };
          };

          if (event.event_type === 'error') {
            const errCode = String(event.error?.code || '').toLowerCase();
            const errMsg = event.error?.message || 'Gemini stream error.';
            if (
              !emittedText &&
              (errCode.includes('unavailable') || errMsg.toLowerCase().includes('high demand'))
            ) {
              return { emittedText: false, transientUnavailable: true, interactionId };
            }
            throw new Error(errMsg);
          }

          if (
            (event.event_type === 'interaction.created' ||
              event.event_type === 'interaction.completed') &&
            event.interaction?.id
          ) {
            interactionId = event.interaction.id;
          } else if (
            event.event_type === 'step.delta' &&
            event.delta?.type === 'text' &&
            event.delta.text
          ) {
            emittedText = true;
            writeEvent({ type: 'delta', text: event.delta.text });
          }
        }
      } catch (err) {
        if (timedOutBeforeFirstEvent && !emittedText && !clientAborted) {
          return { emittedText: false, transientUnavailable: true, interactionId };
        }
        if (clientAborted) {
          return { emittedText, transientUnavailable: false, interactionId };
        }
        throw err;
      } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (activeUpstreamController === controller) {
          activeUpstreamController = null;
        }
      }

      return { emittedText, transientUnavailable: false, interactionId };
    };

    try {
      let activeModel = chatMode === 'fast' ? FAST_CHAT_MODEL : CHAT_MODEL;
      let result =
        chatMode === 'fast'
          ? await streamModel(FAST_CHAT_MODEL, false, null)
          : await streamModel(CHAT_MODEL, true, 6000);

      if (!clientAborted && result.transientUnavailable && !result.emittedText) {
        activeModel = FAST_CHAT_MODEL;
        result = await streamModel(FAST_CHAT_MODEL, false, null);
      }

      if (!clientAborted) {
        if (result.transientUnavailable && !result.emittedText) {
          writeEvent({
            type: 'error',
            error: 'Gemini models are temporarily experiencing high demand. Please try again in a moment.',
            code: 'SERVICE_UNAVAILABLE',
            status: 503,
          });
        } else {
          writeEvent({ type: 'done', interactionId: result.interactionId, model: activeModel });
        }
      }
    } catch (err) {
      const parsed = parseGeminiError(err);
      writeEvent({ type: 'error', error: parsed.message, code: parsed.code, status: parsed.status });
    } finally {
      clearInterval(keepalive);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Image generation endpoint
  app.post('/api/image/generate', imageLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Server Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (prompt.length < 2 || prompt.length > MAX_PROMPT_CHARS) {
      res.status(400).json({
        error: `Prompt must be between 2 and ${MAX_PROMPT_CHARS} characters.`,
        code: 'INVALID_INPUT',
      });
      return;
    }

    const aspectRatio =
      typeof body.aspectRatio === 'string' && ALLOWED_ASPECT_RATIOS.has(body.aspectRatio)
        ? body.aspectRatio
        : '1:1';

    const requestedModel =
      typeof body.model === 'string' && ALLOWED_IMAGE_MODELS.has(body.model)
        ? body.model
        : 'gemini-3.1-flash-lite-image';

    try {
      const interaction = await ai.interactions.create({
        model: requestedModel,
        input: prompt,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio as '1:1' | '16:9' | '4:3' | '3:4' | '9:16',
        },
        store: false,
      });

      let imageData: string | undefined;
      let mimeType = 'image/png';
      let caption = '';

      if (interaction.output_image?.data) {
        imageData = interaction.output_image.data;
        mimeType = interaction.output_image.mime_type || 'image/png';
      } else {
        for (const step of interaction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'image' && block.data && !imageData) {
                imageData = block.data;
                mimeType = block.mime_type || 'image/png';
              } else if (block.type === 'text' && block.text) {
                caption += block.text;
              }
            }
          }
        }
      }

      if (!imageData) {
        res.status(502).json({
          error: 'Gemini completed the request but did not return an image payload.',
          code: 'EMPTY_IMAGE_OUTPUT',
        });
        return;
      }

      res.json({
        imageUrl: `data:${mimeType};base64,${imageData}`,
        mimeType,
        model: requestedModel,
        aspectRatio,
        caption: caption.trim() || undefined,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({
        error: parsed.message,
        code: parsed.code,
      });
    }
  });

  // Catch unknown /api routes cleanly
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  const httpServer = http.createServer(app);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { maxAge: '1d' }));
      app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.use((_req, res) => {
        res.status(500).send('Production build missing. Run "npm run build" before starting.');
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DOOMS AI server listening on http://0.0.0.0:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DOOMS AI server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
