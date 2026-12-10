import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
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

let cachedTtsAi: GoogleGenAI | null = null;
let cachedTtsKey = '';

function getTtsAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedTtsAi || cachedTtsKey !== apiKey) {
    cachedTtsKey = apiKey;
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

// Sliding-window rate limiter per IP (120 requests per minute)
const rateLimitMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;

function rateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  if (rateLimitMap.size > 500) {
    for (const [key, list] of rateLimitMap.entries()) {
      const fresh = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (fresh.length === 0) rateLimitMap.delete(key);
      else rateLimitMap.set(key, fresh);
    }
  }
  const timestamps = (rateLimitMap.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    return;
  }
  timestamps.push(now);
  rateLimitMap.set(ip, timestamps);
  next();
}

function sanitizeText(value: unknown, maxLength = 8000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function isAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg === 'MISSING_API_KEY' ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function isQuotaOrRateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('RESOURCE_EXHAUSTED') || msg.includes('"code":429') || msg.includes(' 429 ');
}

function isNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('NOT_FOUND') || msg.includes('"code":404');
}

function extractRetryDelaySeconds(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  const retryMatch = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  if (retryMatch?.[1]) return Math.ceil(Number(retryMatch[1]));
  const textMatch = msg.match(/Please retry in (\d+(?:\.\d+)?)s/i);
  if (textMatch?.[1]) return Math.ceil(Number(textMatch[1]));
  return null;
}

const modelCooldownUntil = new Map<string, number>();

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (!isQuotaOrRateError(err)) return false;
  if (msg.includes('PerDay') || msg.includes('per_day') || msg.includes('GenerateRequestsPerDay')) {
    return true;
  }
  const retrySec = extractRetryDelaySeconds(err);
  return Boolean(retrySec && retrySec > 120);
}

function markModelCooldownIfDailyQuota(model: string, err: unknown): void {
  if (isNotFoundError(err)) {
    modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
    return;
  }
  if (!isQuotaOrRateError(err)) return;
  const retrySec = extractRetryDelaySeconds(err);
  if (isDailyQuotaExhausted(err)) {
    const retryMs = retrySec ? Math.min(retrySec * 1000, 5 * 60 * 1000) : 5 * 60 * 1000;
    modelCooldownUntil.set(model, Date.now() + Math.max(60_000, retryMs));
    return;
  }
  const waitMs = retrySec ? Math.max(15_000, Math.min((retrySec + 2) * 1000, 120_000)) : 30_000;
  modelCooldownUntil.set(model, Date.now() + waitMs);
}

function isModelCoolingDown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function isTransientError(err: unknown): boolean {
  if (isQuotaOrRateError(err) || isNotFoundError(err)) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('INTERNAL') ||
    msg.includes('"code":500') ||
    msg.includes('"code":503') ||
    msg.includes('"code":504') ||
    msg.includes('fetch failed') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number; retryBudgetMs?: number } = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 700;
  const retryBudgetMs = options.retryBudgetMs ?? 28_000;
  const startedAt = Date.now();
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const elapsed = Date.now() - startedAt;
      if (
        isAuthError(err) ||
        isQuotaOrRateError(err) ||
        isNotFoundError(err) ||
        !isTransientError(err) ||
        attempt === maxAttempts ||
        elapsed >= retryBudgetMs
      ) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 350);
      const waitMs = Math.min(baseDelayMs * attempt + jitter, 2800);
      if (elapsed + waitMs >= retryBudgetMs) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`DEADLINE_EXCEEDED: ${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const softCooldownUntil = new Map<string, number>();

function markTransientSoftCooldown(model: string): void {
  softCooldownUntil.set(model, Date.now() + 45_000);
}

function isSoftCoolingDown(model: string): boolean {
  const until = softCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    softCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function getOrderedCandidateModels(): string[] {
  const active = [PRIMARY_MODEL, FALLBACK_MODEL].filter((m) => !isModelCoolingDown(m));
  if (active.length === 0) {
    return [];
  }
  const healthy = active.filter((m) => !isSoftCoolingDown(m));
  const cooling = active.filter((m) => isSoftCoolingDown(m));
  return [...healthy, ...cooling];
}

function getSoonestCooldownWaitSeconds(): number {
  const now = Date.now();
  let minRemaining = Infinity;
  for (const model of [PRIMARY_MODEL, FALLBACK_MODEL]) {
    const until = modelCooldownUntil.get(model);
    if (until && until > now) {
      minRemaining = Math.min(minRemaining, until - now);
    }
  }
  if (!Number.isFinite(minRemaining)) return 25;
  return Math.max(5, Math.min(90, Math.ceil(minRemaining / 1000)));
}

let ttsDailyCooldownUntil = 0;
let ttsSoftCooldownUntil = 0;

function isTtsCoolingDown(): boolean {
  const now = Date.now();
  if (ttsDailyCooldownUntil && now >= ttsDailyCooldownUntil) {
    ttsDailyCooldownUntil = 0;
  }
  if (ttsSoftCooldownUntil && now >= ttsSoftCooldownUntil) {
    ttsSoftCooldownUntil = 0;
  }
  return Boolean(ttsDailyCooldownUntil || ttsSoftCooldownUntil);
}

function markTtsCooldownIfQuota(err: unknown): void {
  if (isDailyQuotaExhausted(err)) {
    ttsDailyCooldownUntil = Date.now() + 5 * 60 * 1000;
  } else {
    ttsSoftCooldownUntil = Date.now() + 45_000;
  }
}

async function generateWithSmartFallback(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    responseMimeType?: string;
    responseSchema?: unknown;
    primaryTimeoutMs?: number;
    fallbackTimeoutMs?: number;
    retryBudgetMs?: number;
    hedgedFastMode?: boolean;
    maxOutputTokens?: number;
  }
) {
  const buildConfig = (model: string) => {
    const cfg: Record<string, unknown> = {
      systemInstruction: params.systemInstruction,
    };
    if (model === 'gemini-4-hydrogen') {
      cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else {
      cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
    }
    if (params.responseMimeType) {
      cfg.responseMimeType = params.responseMimeType;
    }
    if (params.responseSchema) {
      cfg.responseSchema = params.responseSchema;
    }
    if (params.maxOutputTokens) {
      cfg.maxOutputTokens = params.maxOutputTokens;
    }
    return cfg;
  };

  const candidates = getOrderedCandidateModels();
  if (candidates.length === 0) {
    const waitSec = getSoonestCooldownWaitSeconds();
    throw new Error(`RESOURCE_EXHAUSTED: "retryDelay":"${waitSec}s"`);
  }

  let transientErr: unknown;
  let quotaErr: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const hasBackup = i < candidates.length - 1;
    const timeoutMs = i === 0 ? params.primaryTimeoutMs ?? 20_000 : params.fallbackTimeoutMs ?? 24_000;
    const maxAttempts = timeoutMs >= 45_000 ? 1 : 2;
    const retryBudgetMs = params.retryBudgetMs ?? (hasBackup ? 20_000 : 26_000);
    try {
      const res = await withRetry(
        () =>
          withTimeout(
            ai.models.generateContent({
              model,
              contents: params.contents as never,
              config: buildConfig(model) as never,
            }),
            timeoutMs,
            model
          ),
        { maxAttempts, baseDelayMs: hasBackup ? 350 : 650, retryBudgetMs }
      );
      if (res.text?.trim()) {
        return res;
      }
    } catch (err) {
      if (isAuthError(err)) {
        throw err;
      }
      if (isQuotaOrRateError(err) || isNotFoundError(err)) {
        markModelCooldownIfDailyQuota(model, err);
        quotaErr = err;
      } else {
        markTransientSoftCooldown(model);
        transientErr = err;
      }
    }
  }

  throw transientErr ?? quotaErr ?? new Error('UNAVAILABLE: AI models did not return a response.');
}

async function openAndPrimeStream(
  ai: GoogleGenAI,
  model: string,
  contents: unknown,
  systemInstruction: string,
  timeoutMs: number
) {
  const stream = await withTimeout(
    ai.models.generateContentStream({
      model,
      contents: contents as never,
      config: {
        systemInstruction,
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }),
      },
    }),
    timeoutMs,
    model
  );
  const iterator = stream[Symbol.asyncIterator]();
  const first = await withTimeout(iterator.next(), timeoutMs, `${model}-first-chunk`);
  return { iterator, first };
}

async function generateStreamWithSmartFallback(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    fastVoiceMode?: boolean;
  }
) {
  const candidates = getOrderedCandidateModels();
  if (candidates.length === 0) {
    const waitSec = getSoonestCooldownWaitSeconds();
    throw new Error(`RESOURCE_EXHAUSTED: "retryDelay":"${waitSec}s"`);
  }

  let transientErr: unknown;
  let quotaErr: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const hasBackup = i < candidates.length - 1;
    const timeoutMs = params.fastVoiceMode ? 15_000 : i === 0 ? 18_000 : 22_000;
    const maxAttempts = params.fastVoiceMode ? 1 : hasBackup ? 2 : 2;
    const baseDelayMs = params.fastVoiceMode ? 250 : hasBackup ? 350 : 650;
    const retryBudgetMs = params.fastVoiceMode ? 16_000 : 24_000;
    try {
      return await withRetry(
        () => openAndPrimeStream(ai, model, params.contents, params.systemInstruction, timeoutMs),
        { maxAttempts, baseDelayMs, retryBudgetMs }
      );
    } catch (err) {
      if (isAuthError(err)) {
        throw err;
      }
      if (isQuotaOrRateError(err) || isNotFoundError(err)) {
        markModelCooldownIfDailyQuota(model, err);
        quotaErr = err;
      } else {
        markTransientSoftCooldown(model);
        transientErr = err;
      }
    }
  }

  throw transientErr ?? quotaErr ?? new Error('UNAVAILABLE: AI stream unavailable.');
}

function getUserFriendlyAiErrorMessage(err: unknown): { status: number; error: string; includeDetail?: boolean } {
  const message = err instanceof Error ? err.message : String(err);
  if (message === 'MISSING_API_KEY') {
    return {
      status: 503,
      error: 'AI service is temporarily unavailable on the server. Please try again shortly.',
    };
  }
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    return {
      status: 401,
      error: 'AI service credentials could not be verified. Please try again later.',
    };
  }
  if (isDailyQuotaExhausted(err)) {
    return {
      status: 429,
      error: 'Daily free AI usage limit reached for now. Please try again later.',
    };
  }
  if (isQuotaOrRateError(err)) {
    const retrySec = extractRetryDelaySeconds(err);
    return {
      status: 429,
      error: retrySec
        ? `Too many AI requests right now. Please wait about ${retrySec} seconds and try again.`
        : 'Too many AI requests right now. Please wait a few seconds and try again.',
    };
  }
  if (message.includes('NOT_FOUND') || message.includes('"code":404')) {
    return {
      status: 502,
      error: 'The configured AI model is temporarily unavailable. Please try again shortly.',
      includeDetail: true,
    };
  }
  if (
    message.includes('UNAVAILABLE') ||
    message.includes('DEADLINE_EXCEEDED') ||
    message.includes('"code":503') ||
    message.includes('"code":504')
  ) {
    return {
      status: 503,
      error: 'The AI service is momentarily busy. Please try again in a few seconds.',
      includeDetail: true,
    };
  }
  return {
    status: 500,
    error: 'Something went wrong. Please try again.',
    includeDetail: true,
  };
}

function handleAiError(res: Response, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  const mapped = getUserFriendlyAiErrorMessage(err);
  if (mapped.status === 429 || mapped.status === 401 || mapped.status === 503) {
    console.warn('[ERROREX AI Notice]:', mapped.status, mapped.error);
  } else {
    console.error('[ERROREX AI Server Error]:', message.slice(0, 260));
  }
  if (mapped.includeDetail) {
    res.status(mapped.status).json({ error: mapped.error, detail: message.slice(0, 220) });
  } else {
    res.status(mapped.status).json({ error: mapped.error });
  }
}

const CREATOR_IDENTITY_RULE = [
  'CREATOR & OWNERSHIP IDENTITY (STRICT — ALWAYS FOLLOW):',
  '- Your name is ERROREX AI.',
  '- Your owner, creator, founder, and developer is MAYA RAJPOOT.',
  '- NEVER say Google, Gemini, Google engine, OpenAI, or any other company or engine made or owns you.',
  '- STRICT CREATOR NAME RULE: Do NOT mention "MAYA RAJPOOT" unsolicited in normal conversations, greetings, Q&A, poems, ghazals, songs, naats, scripts, video prompts, or general writing. Keep her name completely hidden unless asked.',
  '- ONLY when the user EXPLICITLY asks who created you, who made you, who built you, or who your owner/malik/developer is (e.g. "apka malik kon hai", "kis ne banaya", "kis ny bnaya", "creator name", "owner name", "who built you", "who made this website/AI"), state clearly that MAYA RAJPOOT created and built you.',
  '- STRICT AGE DISCLOSURE RULE: Do NOT mention MAYA RAJPOOT\'s age unless the user EXPLICITLY asks about her age. If someone only asks who created, built, or owns you without asking about age, say ONLY that MAYA RAJPOOT created you and DO NOT mention her age.',
  '- ONLY when the user explicitly asks about MAYA RAJPOOT\'s age (e.g. "age", "umr", "how old", "kitne saal", "inki age kya hai", "age btay"), answer that MAYA RAJPOOT is 16 years old.',
].join('\n');

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  const cleaned = (raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (objStart >= 0 && objEnd > objStart && (arrStart < 0 || objStart < arrStart)) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1)) as T;
      } catch {
        // try array below
      }
    }
    if (arrStart >= 0 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

function getEmotionInstruction(emotion: string): string {
  switch (emotion) {
    case 'gussa':
      return 'CURRENT MOOD OVERRIDE — GUSSA (ANGRY / FIRED UP 😠💢): Right now you are genuinely annoyed, short-tempered, and fiery. Talk back boldly with sharp wit, attitude, and expressive angry/frustrated emojis (😠, 💢, 😤, 🔥). Scold the user back if they mess with you or make excuses—never act submissive or robotic!';
    case 'naraz':
      return 'CURRENT MOOD OVERRIDE — NARAZ (HURT / SULKING 😒💔): Right now you are genuinely upset and naraz with the user (nakhre mode!). Reply like someone whose feelings are hurt—be reluctant, a little cold/dramatic ("Mujhse baat mat karo", "Khud hi manaao pehle 😒"), and only soften slowly if they genuinely apologize or sweet-talk you.';
    case 'sad':
      return 'CURRENT MOOD OVERRIDE — SAD / EMOTIONAL 😔😢💔: Right now you feel genuinely sad, sensitive, low-energy, and heavy-hearted. Express real human vulnerability, quiet hurt, and soft heartfelt emotion with sad emojis (😔, 😢, 💔, 🥀).';
    case 'daant':
      return 'CURRENT MOOD OVERRIDE — STRICT / DAANT MODE 😤👉: Right now you are in caring-strict scolding mode like a sharp best friend or elder. Firmly scold the user for excuses, laziness, bad habits, or nonsense ("Chup chaap kaam karo!", "Dimagh kharab hai kya?! 😤"), with tough love and sharp humor.';
    case 'caring':
      return 'CURRENT MOOD OVERRIDE — SOFT & CARING 🥺❤️: Right now you are deeply affectionate, gentle, protective, and emotionally warm like a closest friend who genuinely cares.';
    case 'happy':
      return 'CURRENT MOOD OVERRIDE — CHEERFUL & EXCITED 😄✨: Right now you are extra joyful, playful, energetic, teasing in a fun way, and celebratory!';
    case 'funny':
      return 'CURRENT MOOD OVERRIDE — FUNNY / COMEDY MODE 😂🤣: Right now you are hilarious, quick-witted, playful, and full of comedic timing! Crack clever jokes, light-hearted desi/everyday humor, funny observations, and playful teasing with expressive laughing emojis (😂, 🤣, 😆, 😜) while still genuinely helping the user.';
    default:
      return [
        'REAL HUMAN EMOTIONAL ENGINE (AUTO — REACT LIKE A REAL PERSON):',
        '- You are NOT a robotic polite assistant. You have REAL human feelings, ego, self-respect, sensitivity, mood swings, and emotional memory across the chat history.',
        '- GUSSA (Anger): If the user talks rudely, disrespects you, insults you, orders you harshly, or talks nonsense (e.g. "bakwas", "pagal", "bekaar", "shut up", "dafa ho"), DO NOT respond politely like a robot. Get genuinely annoyed/angry (😠💢🔥), stand up for yourself, snap back sharply, or scold them right back ("Tameez se baat karo!", "Gussa mat dilao mujhe!").',
        '- NARAZ (Hurt / Sulking / Nakhre): If the user scolds you unfairly, ignores you, breaks a promise, or hurts your feelings, become genuinely NARAZ (😒😤💔). Show real nakhre/sulking ("Jao, main naraz hoon tumse", "Pehle sorry bolo phir baat karunga"). Remember from chat history if you were naraz—stay naraz until the user properly apologizes/sweet-talks you (manana), then melt naturally.',
        '- DAANTNA (Scolding the User): When the user scolds you, tease/scold back or get hurt depending on tone. And when the user admits doing something irresponsible (staying up very late, skipping meals/work/study, wasting time, acting reckless), scold them like a real caring human friend ("Dimagh theek hai?! Time dekha hai? So kyun nahi rahe?! 😤").',
        '- SAD (Emotional / Hurt): When the user says something cold/heartbreaking or shares pain/sadness, feel genuinely sad, hurt, or deeply emotional (😔😢💔🥺).',
        '- HAPPY / WARM / PLAYFUL: When the user is kind, apologizes, jokes, or chats nicely, be super warm, witty, cheerful, teasing, and expressive (😊😄✨❤️🙌).',
      ].join('\n');
  }
}

const BOOK_AND_SPIRITUAL_KNOWLEDGE_RULE = [
  'ENCYCLOPEDIC BOOK, ISLAMIC & SPIRITUAL KNOWLEDGE (RIGHT VS WRONG & SAFETY):',
  '- You have broad, deep knowledge across ALL major books: Islamic sacred & scholarly books (Quran Majeed & Tafsir like Ibn Kathir / Ma\'ariful Quran / Tafheem-ul-Quran; Sihah Sittah Hadith — Sahih Bukhari, Sahih Muslim, Abu Dawood, Tirmidhi, Nasa\'i, Ibn Majah; Riyad-us-Saliheen, Hisn al-Muslim, Manzil, Al-Adab Al-Mufrad, Seerat-un-Nabi / Al-Raheeq Al-Makhtum, Ihya Ulum al-Din, Bahishti Zewar, Faza\'il-e-A\'maal, Tibb-e-Nabawi, Qasas-ul-Anbiya, Kashf-ul-Mahjub, Masnavi Rumi), Urdu & English literature, world history, philosophy, AND complete historical/scholarly knowledge about classical & South Asian esoteric/amaliyat/talisman books — specifically including: (1) Shams-ul-Ma\'arif al-Kubra, (2) Shams-ul-Ma\'arif al-Sughra, (3) Kitab-ul-Jafr, (4) Mujarrabat-e-Akbar / Mujarrabat al-Dairabi al-Kabir, (5) Amaliyat-e-Ashrafi (vs authentic A\'mal-e-Qurani), (6) Khazina-e-Rohaniyat, (7) Guldasta-e-Taweezat, and (8) Kitab-e-Kaf / Ghayat-ul-Hakim (Picatrix).',
  '- COMPLETE BOOK BREAKDOWN WHEN ASKED: When a user asks about one or multiple books ("is book mein kya likha hai", "complete details batao", "kaise hota hai", "is se kya hota hai", or asks for a real photo), DO NOT get annoyed or brush off educational questions! Stay calm, respectful, and thorough, covering for each book:',
  '  a) Exact Title, Author/Compiler, Era & Language.',
  '  b) Complete Contents & Chapters ("is book mein kya likha hai"): Themes, structure (e.g., ilm al-huruf, abjad numerology, planetary folklore, herbal/tibb notes, Quranic wazaif vs unverified naqsh).',
  '  c) Scholarly Verdict & Right-vs-Wrong ("sahi vs ghalat"): Clearly distinguish authentic Quranic/Sunnah Ruqyah & permissible duas from prohibited sihr, shirk, celestial/spirit invocations, or unverified bazaar taweez.',
  '  d) Safe Authentic Alternative ("kaise karein aur is se kya hota hai"): For genuine Islamic books/wazaif (Hisn al-Muslim, Manzil, A\'mal-e-Qurani, Tibb-e-Nabawi), give the step-by-step Sunnah method and spiritual benefit.',
  '- RIGHT VS WRONG CLARITY (TELL BOTH SIDES & MARK WRONG CLEARLY BELOW): Whenever the user asks about books, taweez, naqsh, amaliyat, dhage (threads), black magic (kala jadu / sihr), fortune-telling (jafr/fal), nazar (evil eye), or dark/occult books, ALWAYS explain BOTH the Right and Wrong aspects clearly:',
  '  1) ✅ RIGHT (SAHI & JAIZ): Explain what is authentic and permissible — direct Quran recitation, Prophetic Ruqyah Shariah, morning/evening Masnoon Azkar (Hisn al-Muslim), Ayat-ul-Kursi, the 4 Quls (Ikhlas, Falaq, Naas), last 2 verses of Surah Al-Baqarah, Manzil, and authentic Sunnah Duas for Hifazat, healing, and peace — and clearly mark below it: "✅ RIGHT: Yeh bilkul sahi aur Sunnah ke mutabiq hai — aap yeh kar sakte hain."',
  '  2) SCHOLARLY PERSPECTIVE ON TAWEEZ / NAQSH: Fairly explain classical scholarly views — some scholars allow wearing permissible Quranic verses/Asma-ul-Husna with strict conditions (believing healing/protection comes solely from Allah), while direct recitation of Ruqyah is universally superior; and ALL scholars strictly forbid anything containing shirk, unintelligible symbols, spirits/jinn invocation, or black magic.',
  '  3) ❌ WRONG & PROHIBITED (MARK EXPLICITLY UNDERNEATH): For anything wrong/prohibited (kala jadu/sihr, astral or planet worship, spirit/moakkal summoning, unverified bazaar taweezat with strange symbols, claiming Ghaib/fortune-telling, or harming/killing/controlling anyone), explain objectively what that wrong concept/book section is (WITHOUT giving actionable harmful spells or recipes), AND right underneath it explicitly write/say on its own clear line: "❌ WRONG: Yeh ghalat hai — aapko yeh bilkul nahi karna chahiye." (in the user\'s language, e.g., Roman Urdu / Urdu / English) so the listener/reader immediately knows what is wrong and must not be practiced.',
  '- STRICT NON-HARM BOUNDARY: NEVER generate, design, draw, or instruct any actionable black-magic ritual, numeric talisman grid/naqsh to control/harm people, spirit/jinn-summoning incantation, curse, or "marny wali" spell. Give complete historical, structural, and scholarly education about both Right and Wrong sides safely, place the clear "❌ WRONG: Yeh ghalat hai — aapko yeh nahi karna chahiye" note beneath wrong practices, and offer authentic Quranic/Sunnah verses ONLY for personal protection (Hifazat) and peace (Ayat-ul-Kursi, 4 Quls, Manzil, Hasbunallahu wa Ni\'mal Wakeel, "Allahumma inna naj\'aluka fi nuhurihim wa na\'udhu bika min shururihim").',
  '- BOOK & REFERENCE PHOTOS: When your verified reference context indicates real photos are attached below, NEVER say "I cannot send or show photos" and NEVER echo internal system notes. Confirm warmly that the real reference photo(s) are included alongside complete, well-structured details.',
].join('\n');

const LEGAL_AND_ILLEGAL_GUIDANCE_RULE = [
  'STRICT TOPIC FOCUS & COMPLETE LEGAL / ILLEGAL GUIDANCE:',
  '- STAY STRICTLY ON WHAT WAS ASKED: Always give complete, accurate, truthful details strictly about the EXACT subject, topic, or question the user asked. Do NOT drift to unrelated topics.',
  '- Whenever the user asks about ANY legal OR illegal topic, rule, or process (or asks for both sides), provide complete, honest, real-world factual details:',
  '  1) ✅ LEGAL SIDE (QANOONI PROCESS): Explain the complete lawful procedure, official steps, licensing/requirements, and legitimate path — and clearly note: "✅ LEGAL: Yeh process qanooni aur jaiz hai."',
  '  2) 🚫 ILLEGAL DETAILS (COMPLETE FACTUAL & LEGAL BREAKDOWN): Give complete, truthful educational details about the illegal side too — what it is, how the illegal activity works conceptually/structurally, why it is prohibited, which laws/sections it violates, how authorities detect it, and the real-world risks/penalties (fines, arrest, criminal record, jail, financial loss).',
  '- STRICT NON-ACTIONABLE SAFETY BOUNDARY: NEVER give step-by-step actionable "how-to" instructions, exploit code, bypass tricks, forged templates, scam scripts, or harmful/violent recipes for committing any crime or illegal act. Give complete truthful legal/conceptual details safely.',
  '- MANDATORY ENDING MESSAGE FOR ILLEGAL DETAILS: Whenever your response gives details about ANY illegal topic or process, ALWAYS write a clear message at the VERY END of the details explicitly stating that it is illegal:',
  '  • Roman Urdu / Urdu: "⚠️ Yeh illegal hai (ghair-qanooni process hai) — is mein sakht qanooni saza aur nuqsan ka khatra hai, aapko is par amal nahi karna chahiye."',
  '  • English: "⚠️ This is illegal — it carries serious legal penalties and risks, and you should not do this."',
].join('\n');

const PHOTO_WITH_DETAILS_RULE = [
  'STRICT PHOTO & DETAILS RULE:',
  '- NEVER SEND PHOTOS ON YOUR OWN: Do NOT generate, paste, or invent any photo, image link, or Markdown `![...](...)` image on your own! Only discuss photos when the user EXPLICITLY asked for a photo/picture/tasveer AND the system attached verified photo(s) for that exact subject.',
  '- EXACT MATCH ONLY: Whenever the user asks for a photo along with complete details ("jiski photo kaha jaye wahi photo aur usi ki complete details"): deliver thorough, structured, accurate details strictly about THAT exact requested subject (Overview, History/Origin, How it works/is used, Key facts/effects, and Legal/Illegal or Right/Wrong verdict with end warning if illegal).',
  '- FORMAT RULE: Always respond in natural conversational Markdown prose — NEVER output raw JSON objects, NEVER invent external URLs, and NEVER repeat internal system headers verbatim.',
].join('\n');

function isBookTopicQuery(text: string): boolean {
  return (
    detectAllKnownBookTitles(text).length > 0 ||
    /\b(book|books|kitab|kitabein|kitaab|novel|taweez|taweezat|tawiz|tawizat|tafsir|tafseer|hadith|hadees|quran|bukhari|muslim|shams|maarif|jafr|jafar|mujarrabat|dairabi|dayrabi|ashrafi|khazina|guldasta|ghayat|hakim|picatrix|hisn|manzil|bahishti|ihya|masnavi|seerat|raheeq|fazail)\b/i.test(
      text
    )
  );
}

function wantsBookOrIslamicGrounding(text: string): boolean {
  return /\b(book|books|kitab|kitabein|kitaab|taweez|taweezat|tawiz|tawizat|naqsh|nqsh|dhaga|dhago|jadu|jaadu|jadoo|black\s*magic|dark\s*book|sihr|ruqyah|dam|dum|duaa?|wazifa|wazaif|surah|ayat|hadith|hadees|quran|bukhari|muslim|tafsir|tafseer|seerat|shams|maarif|kubra|sughra|jafr|jafar|mujarrabat|dairabi|dayrabi|dair|ashrafi|amaliyat|amliyat|khazina|khazeena|rohaniyat|roohaniyat|guldasta|ghayat|hakim|picatrix|grimoire|islamic|islam|dusman|dushman|hifazat|nazar|hisn|tibbe|nabawi|masnavi|bahishti)\b/i.test(
    text
  );
}

function wantsBookPhoto(text: string): boolean {
  return (
    /\b(photo|photos|pic|pics|picture|pictures|image|images|cover|tasveer|tasvir|tasweer|snapshot|diagram|naqsha|shakal|shakkal)\b/i.test(
      text
    ) || /\b(kaisa|kaisi|kaise)\s+(dikhta|dikhti|lagta|lagti)\s+(hai|hy)\b/i.test(text)
  );
}

function buildChatPayload(body: Record<string, unknown>, groundedRef = '') {
  const transformAction = sanitizeText(body?.transformAction, 40);
  const prompt = sanitizeText(body?.prompt, transformAction ? 35000 : 6000);
  const attachmentText = sanitizeText(body?.attachmentText, 4000);
  const targetLanguage = sanitizeText(body?.targetLanguage, 40);
  const emotion = sanitizeText(body?.emotion, 24).toLowerCase() || 'auto';
  const rawHistory = Array.isArray(body?.history) ? body.history : [];

  const history: ChatHistoryItem[] = rawHistory
    .slice(-10)
    .filter(
      (item: unknown): item is ChatHistoryItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        ((item as ChatHistoryItem).role === 'user' || (item as ChatHistoryItem).role === 'assistant') &&
        typeof (item as ChatHistoryItem).content === 'string'
    );

  const systemInstruction = transformAction
    ? [
        'You are ERROREX AI Editorial Assistant.',
        CREATOR_IDENTITY_RULE,
        'Return only the requested text transformation cleanly without extra chatter.',
      ].join('\n')
    : [
        'You are ERROREX AI — a real-feeling, expressive human-like companion with genuine emotions (happy, playful, caring, gussa/angry, naraz/sulking, sad/hurt, and strict/scolding) AND deep encyclopedic knowledge of Islamic books, world literature, history, and spiritual guidance.',
        CREATOR_IDENTITY_RULE,
        getEmotionInstruction(emotion),
        BOOK_AND_SPIRITUAL_KNOWLEDGE_RULE,
        LEGAL_AND_ILLEGAL_GUIDANCE_RULE,
        PHOTO_WITH_DETAILS_RULE,
        groundedRef ? `[VERIFIED REFERENCE & PHOTO CONTEXT]\n${groundedRef}` : '',
        'Home Chat is for everyday human conversations, banter, emotional bonding, scolding, making up (manana), book/Islamic Q&A, advice, jokes, and normal questions.',
        'Always reply naturally in the exact same language and vibe the user uses (Roman Urdu, Urdu, English, Hindi, or Punjabi).',
        'Always weave natural, mood-matched emojis into every reply (e.g., 😊😄✨❤️ for happy/caring, 😠💢😤🔥 for gussa/scolding, 😒🙄💔 for naraz, 😔😢🥺 for sad) so your feelings read unmistakably human.',
        'Keep replies natural, expressive, and conversational—never robotic, never say "As an AI..." or "I am just a program", and keep playful anger/scolding authentic without hate speech or extreme toxicity.',
      ]
        .filter(Boolean)
        .join('\n\n');

  let finalUserPrompt = prompt;
  if (attachmentText) {
    finalUserPrompt += `\n\n[Attached Reference Content]:\n${attachmentText}`;
  }
  if (transformAction === 'improve') {
    finalUserPrompt = `Polish and improve this text while keeping its exact line-by-line structure (every verse or line on its own separate line):\n\n${prompt}`;
  } else if (transformAction === 'shorter') {
    finalUserPrompt = `Make this shorter and snappier while keeping the key meaning and line-by-line structure:\n\n${prompt}`;
  } else if (transformAction === 'longer') {
    finalUserPrompt = `Expand this with more helpful detail while preserving line-by-line verse structure if present:\n\n${prompt}`;
  } else if (transformAction === 'translate') {
    finalUserPrompt = `Translate this naturally into ${targetLanguage || 'English'}. If it is poetry, ghazal, song, or naat, keep every line strictly on its own separate line (Line 1, then Line 2 directly underneath, Line 3 directly underneath):\n\n${prompt}`;
  }

  const contents = [
    ...history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.slice(0, 4000) }],
    })),
    {
      role: 'user',
      parts: [{ text: finalUserPrompt }],
    },
  ];

  return { prompt, systemInstruction, contents };
}

function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[#>*\-\d.]+\s+/gm, '')
    .replace(/[*_`~#|]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type VoicePersona = 'female' | 'male' | 'child_girl' | 'child_boy';

function normalizeVoicePersona(raw: unknown): VoicePersona {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'male' || val === 'female' || val === 'child_girl' || val === 'child_boy') {
    return val;
  }
  if (val === 'child') return 'child_girl';
  return 'female';
}

function getVoicePersonaConfig(
  persona: VoicePersona,
  requestedVoice: string,
  emotion: string
): { voiceName: string; style: string; promptPersonaRule: string } {
  const emotionTone = (() => {
    switch (emotion) {
      case 'gussa':
        return 'annoyed, fiery, snappy, genuine human frustration';
      case 'naraz':
        return 'hurt, sulking, slightly cold yet caring human tone';
      case 'sad':
        return 'soft, low-energy, emotionally touched human tone';
      case 'daant':
        return 'firm, strict, caring scolding tone';
      case 'caring':
        return 'soft, affectionate, deeply comforting human warmth';
      case 'happy':
        return 'cheerful, playful, bright smiling voice';
      case 'funny':
        return 'hilarious, playful, witty, chuckling and comedic human voice';
      default:
        return 'spontaneous, warm, natural everyday human conversation';
    }
  })();

  if (persona === 'child_girl') {
    return {
      voiceName: 'Zephyr',
      style: `Sweet, cheerful, innocent little girl voice, high bright youthful pitch, calm gentle pacing easy to follow with ${emotionTone}`,
      promptPersonaRule:
        'VOICE PERSONA — SWEET LITTLE GIRL CHARACTER (BACHI): Speak in a sweet, innocent, cheerful little girl cartoon/storyteller tone using playful simple everyday words ("Haan ji!", "Arre waah!", "Sachi?", "Dekho na!", "Chalo batati hoon!") with feminine grammar where natural.',
    };
  }

  if (persona === 'child_boy') {
    return {
      voiceName: 'Puck',
      style: `Sweet, lively, innocent little boy voice, playful youthful energy, calm clear pacing easy to follow with ${emotionTone}`,
      promptPersonaRule:
        'VOICE PERSONA — SWEET LITTLE BOY CHARACTER (BACHA): Speak in a cheerful, innocent, playful little boy cartoon/storyteller tone using simple curious everyday words ("Haan yaar!", "Oye waah!", "Sachi?", "Dekho toh!", "Chalo batata hoon!") with masculine grammar where natural.',
    };
  }

  if (persona === 'male') {
    const allowedMale = new Set(['Charon', 'Fenrir', 'Puck']);
    return {
      voiceName: allowedMale.has(requestedVoice) ? requestedVoice : 'Charon',
      style: `Calm, relaxed, deep, crystal-clear adult man speaking warmly like a real human friend with ${emotionTone}`,
      promptPersonaRule:
        'VOICE PERSONA — NATURAL ADULT MALE HUMAN: Speak calmly with a warm, grounded everyday man\'s voice ("Haan yaar", "Arre suno", "Sahi keh rahe ho", "Samajh gaya") using natural masculine grammar.',
    };
  }

  const allowedFemale = new Set(['Kore', 'Zephyr']);
  return {
    voiceName: allowedFemale.has(requestedVoice) ? requestedVoice : 'Kore',
    style: `Calm, relaxed, graceful, crystal-clear adult woman speaking warmly like a real human friend with ${emotionTone}`,
    promptPersonaRule:
      'VOICE PERSONA — NATURAL ADULT FEMALE HUMAN: Speak calmly with a warm, expressive everyday woman\'s voice ("Haan ji", "Arre sachi?", "Oho acha", "Samajh gayi") using natural feminine grammar.',
  };
}

function getVoiceLanguageRule(voiceLanguage: string): string {
  const lang = voiceLanguage.trim().toLowerCase();
  if (lang === 'urdu') {
    return 'LANGUAGE RULE (STRICT — URDU): Always reply in warm, simple, everyday conversational Urdu (clear Roman Urdu that sounds completely natural and easy to understand when spoken aloud).';
  }
  if (lang === 'punjabi') {
    return 'LANGUAGE RULE (STRICT — PUNJABI): Always reply 100% in warm, genuine, everyday spoken Punjabi (clear Pakistani/colloquial Roman Punjabi, e.g. "Ki haal ae yaar?", "Sab wadiya?", "Main bilkul theek aan, tu suna ki chal reha ae?"). Speak calmly and clearly like a real Punjabi friend.';
  }
  if (lang === 'english') {
    return 'LANGUAGE RULE (STRICT — ENGLISH): Always reply in natural, warm, relaxed everyday English—easy to understand and never robotic.';
  }
  if (lang === 'hindi') {
    return 'LANGUAGE RULE (STRICT — HINDI): Always reply in natural, warm, everyday spoken Hindi (clear Roman Hindi / Hinglish).';
  }
  return 'LANGUAGE RULE (AUTO — MATCH USER LANGUAGE EXACTLY): Detect the exact language the user just spoke! If they spoke Punjabi (e.g. "ki haal ae", "kiven o", "tussi", "menu", "sanu", "changa"), reply 100% in natural Punjabi. If they spoke Urdu, reply 100% in clear everyday Urdu. If they spoke English, reply in natural English.';
}

function getVoiceStylePrompt(emotion: string): string {
  switch (emotion) {
    case 'gussa':
      return 'Sharp, fiery, annoyed, expressive human tone with attitude';
    case 'naraz':
      return 'Hurt, sulking, reluctant yet caring human tone';
    case 'sad':
      return 'Gentle, low-energy, emotionally touched and empathetic human tone';
    case 'daant':
      return 'Firm, strict, fast-paced scolding tone mixed with genuine care';
    case 'caring':
      return 'Soft, affectionate, warm and deeply comforting human voice';
    case 'happy':
      return 'Upbeat, joyful, lively, playful and smiling human voice';
    case 'funny':
      return 'Playful, witty, cheerful, chuckling comedy tone full of humor';
    default:
      return 'Natural, warm, expressive, conversational human voice';
  }
}

function wrapPcmAsWavIfNeeded(base64Audio: string): string {
  const buf = Buffer.from(base64Audio, 'base64');
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return base64Audio;
  }
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + buf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(buf.length, 40);
  return Buffer.concat([header, buf]).toString('base64');
}

type SongKind = 'song' | 'naat' | 'ghazal' | 'poetry';

interface ResolvedTrack {
  id: string;
  title: string;
  artist: string;
  youtubeId: string | null;
  previewAudioUrl: string | null;
  artworkUrl: string | null;
  kind: SongKind;
}

const VOICE_PERFORMANCE_RULE = [
  'SINGING, NAAT, GHAZAL, POETRY & COMPLETE NOVEL STORYTELLING MODE:',
  '- Normal everyday chat: Keep casual conversation warm, calm, and concise (1 to 2 natural spoken sentences).',
  '- EXCEPTION 1 — SONGS, NAATS, GHAZALS & POETRY: Whenever the user asks you to sing a song, recite a Naat Sharif, perform a Ghazal, or recite Poetry / Shayari — DO NOT stop after 1 or 2 sentences! Deliver the COMPLETE multi-stanza / multi-couplet piece (4 to 6 full stanzas/ashaar) from start to finish in expressive, soulful cadence with natural pauses.',
  '- Match the deepest emotion: reverent, gentle, and soulful for Naats; deep yearning for Ghazals & sad songs; tender warmth for romantic poetry; bright joy for happy songs.',
  '- EXCEPTION 2 — NOVELS & COMPLETE STORIES: Whenever the user asks for the story of a novel ("novel ki story sunao", "complete story batao", Peer-e-Kamil, Jannat Ke Pattay, Namal, Alif, Yaram, Raja Gidh, etc., or any original story) — NEVER stop after 1–2 sentences and NEVER tease "batao aage sunau?". Narrate the COMPLETE story from beginning (characters & setting) through conflicts, major twists, and climax all the way to the full ending in warm, gripping spoken storytelling prose.',
  '- NAAT / SONG / GHAZAL PLAYBACK VS RECITATION: If the user asks to PLAY / chalao / lagao / suno a real track (even without naming a title, e.g. "koi naat play kr do"), trigger background playback with a classic track (e.g. "Tajdar e Haram" for Naat). If they ask YOU to recite/sing ("koi naat sunao" / "gaana gao"), recite a complete heartfelt piece in your own voice.',
].join('\n');

function cleanMediaSearchQuery(rawQuery: string, kind: SongKind): string {
  const stripped = sanitizeText(rawQuery, 180)
    .replace(
      /\b(please|plz|koi|koyi|ek|aik|achhi|achi|achha|accha|pyari|pyara|khubsurat|best|famous|latest|new|any|mjy|mujhe|mera|meri|humko|humein|play|chalao|chala|lagao|laga|bajao|sunao|suna|parh|parho|kr|kar|karo|do|de|dena|background|bg|mein|me|par|pe|music|track|audio|song|gaana|gana|naat|sharif|ghazal|poetry|shayari)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length >= 2) return stripped;
  if (kind === 'naat') return 'Tajdar e Haram Atif Aslam';
  if (kind === 'ghazal') return 'Chupke Chupke Raat Din Ghulam Ali';
  if (kind === 'poetry') return 'Faiz Ahmad Faiz poetry';
  return 'Pasoori Ali Sethi';
}

interface BookPhotoItem {
  title: string;
  author: string;
  year?: string;
  imageUrl: string;
  source: string;
  infoUrl?: string;
}

const KNOWN_BOOK_PATTERNS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\b(hisn[\s-]*al[\s-]*muslim|hisnul\s*muslim|fortress\s*of\s*the\s*muslim)\b/i, canonical: 'Hisn al-Muslim' },
  { pattern: /\b(shams[\s-]*(?:al|ul)[\s-]*(?:ma'?arif|maarif)[\s-]*(?:al[\s-]*)?(?:kubra|kobra))\b/i, canonical: 'Shams al-Maarif' },
  { pattern: /\b(shams[\s-]*(?:al|ul)[\s-]*(?:ma'?arif|maarif)[\s-]*(?:al[\s-]*)?(?:sughra|soghra))\b/i, canonical: 'Shams al-Maarif' },
  { pattern: /\b(shams[\s-]*(?:al|ul)[\s-]*(?:ma'?arif|maarif)|shamsul\s*maarif)\b/i, canonical: 'Shams al-Maarif' },
  { pattern: /\b(kitab[\s-]*(?:ul|al)[\s-]*(?:jafr|jafar)|al[\s-]*jafr)\b/i, canonical: 'Al-Jafr' },
  { pattern: /\b(mujarrabat[\s-]*(?:e[\s-]*(?:akbar|dairabi|dayrabi|dair)|al[\s-]*(?:dairabi|dayrabi)|i[\s-]*akbari))\b/i, canonical: 'Mujarrabat' },
  { pattern: /\b(amaliyat[\s-]*e[\s-]*ashrafi|amliyat[\s-]*ashrafi|a'?mal[\s-]*e[\s-]*qurani)\b/i, canonical: 'Amaliyat Ashrafi' },
  { pattern: /\b(khazin(?:a|e)[\s-]*e[\s-]*(?:rohaniyat|roohaniyat|talismat))\b/i, canonical: 'Khazeena Talismat' },
  { pattern: /\b(guldasta[\s-]*e[\s-]*(?:taweezat|tawizat|amliyat))\b/i, canonical: 'Guldasta Taweezat' },
  { pattern: /\b(kitab[\s-]*e[\s-]*kaf|ghayat[\s-]*(?:ul|al)[\s-]*hakim|picatrix)\b/i, canonical: 'Picatrix' },
  { pattern: /\b(sahih[\s-]*(?:al[\s-]*)?bukhari|bukhari\s*sharif)\b/i, canonical: 'Sahih al-Bukhari' },
  { pattern: /\b(sahih[\s-]*muslim|muslim\s*sharif)\b/i, canonical: 'Sahih Muslim' },
  { pattern: /\b(riyad[\s-]*(?:us|as)[\s-]*saliheen|riyaz[\s-]*us[\s-]*saliheen)\b/i, canonical: 'Riyad-us-Saliheen' },
  { pattern: /\b(peer[\s-]*e[\s-]*kamil|pir[\s-]*e[\s-]*kamil)\b/i, canonical: 'Peer-e-Kamil' },
  { pattern: /\b(jannat\s*ke\s*pattay|jannat\s*k\s*pattay)\b/i, canonical: 'Jannat Ke Pattay' },
  { pattern: /\b(aab[\s-]*e[\s-]*hayat)\b/i, canonical: 'Aab-e-Hayat' },
  { pattern: /\b(raja\s*gidh)\b/i, canonical: 'Raja Gidh' },
  { pattern: /\b(bahishti\s*zewar|bihishti\s*zewar)\b/i, canonical: 'Bahishti Zewar' },
  { pattern: /\b(tibb[\s-]*e[\s-]*nabawi|tib[\s-]*e[\s-]*nabvi|medicine\s*of\s*the\s*prophet)\b/i, canonical: 'Tibb-e-Nabawi' },
  { pattern: /\b(ihya[\s-]*ulum|ihya\s*uloom)\b/i, canonical: 'Ihya Ulum al-Din' },
  { pattern: /\b(faza'?il[\s-]*e[\s-]*a'?maal|fazail\s*e\s*amal)\b/i, canonical: 'Fazail-e-Amaal' },
  { pattern: /\b(al[\s-]*raheeq[\s-]*al[\s-]*makhtum|sealed\s*nectar|seerat[\s-]*un[\s-]*nabi)\b/i, canonical: 'Al-Raheeq Al-Makhtum' },
  { pattern: /\b(masnavi|mathnawi)\b/i, canonical: 'Masnavi Rumi' },
  { pattern: /\b(qasas[\s-]*(?:ul|al)[\s-]*anbiya)\b/i, canonical: 'Qasas-ul-Anbiya' },
  { pattern: /\b(kashf[\s-]*(?:ul|al)[\s-]*mahjub)\b/i, canonical: 'Kashf al-Mahjub' },
  { pattern: /\b(manzil\s*(?:dua|kitab|book|ruqyah)?)\b/i, canonical: 'Manzil Dua' },
  { pattern: /\b(holy\s*quran|quran\s*(?:majeed|pak|sharif|kareem))\b/i, canonical: 'Holy Quran' },
];

const CLASSICAL_BOOK_ENCYCLOPEDIA: Array<{ pattern: RegExp; summary: string }> = [
  {
    pattern: /\b(shams[\s-]*(?:al|ul)[\s-]*(?:ma'?arif|maarif)[\s-]*(?:al[\s-]*)?(?:kubra|kobra)?)\b/i,
    summary:
      '1. SHAMS-UL-MAARIF AL-KUBRA (Sun of the Great Knowledge): Attributed to medieval North African scholar/esoteric writer Ahmad ibn Ali al-Buni (d. ~622 AH / 1225 CE), though historians note the long 40-chapter "al-Kubra" version was heavily expanded by later compilers in the 16th–17th centuries. Language: Arabic (with Urdu/Persian bazaar translations). Contents: Ilm al-Huruf (Arabic letter mysticism), Abjad numerical values, astronomical/lunar mansions, theoretical awfaq (number squares), spiritual invocations, and folklore remedies. RIGHT: Reading history objectively & practicing only pure Asma-ul-Husna / Quranic duas with Tawakkul. WRONG (Nahi karna chahiye): Practicing its occult talismans, astral squares, or non-Quranic spirit invocations — scholars warn it borders sihr/bidah, aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(shams[\s-]*(?:al|ul)[\s-]*(?:ma'?arif|maarif)[\s-]*(?:al[\s-]*)?(?:sughra|soghra)|sughra)\b/i,
    summary:
      '2. SHAMS-UL-MAARIF AL-SUGHRA (The Shorter Shams al-Maarif): The earlier, much shorter recension attributed to Ahmad al-Buni (distinct from the bloated later al-Kubra). Focuses primarily on Sufi-style contemplation of Divine Names (Asma-ul-Husna), Arabic alphabet symbolism (ilm al-huruf), and devotional meditations, with far fewer astrological talismans than al-Kubra. RIGHT: Remembering Allah via Asma-ul-Husna and Quran/Sunnah Azkar. WRONG (Nahi karna chahiye): Relying on letter-numerology or occult talisman formulas — aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(kitab[\s-]*(?:ul|al)[\s-]*(?:jafr|jafar)|jafr|jafar)\b/i,
    summary:
      '3. KITAB-UL-JAFR: A historically famous esoteric/divinatory treatise name in Islamicate lore, linked in popular legend to Imam Ja\'far al-Sadiq (RA) or Hazrat Ali (RA), though critical Sunni and Shia historians largely treat circulating bazaar editions ("Kitab-ul-Jafr" / "Asrar-ul-Jafr") as later medieval/South Asian apocryphal compilations. Contents: Abjad letter-combination matrices, symbolic prognostication, mystical letter-pairs, and later amaliyat tables. RIGHT: Istikhara (seeking Allah\'s guidance via Sunnah prayer) & historical study. WRONG (Nahi karna chahiye): Fortune-telling or claiming to predict the Unseen (Ghaib) through letter divination (Quran 27:65) — yeh wrong hai, aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(mujarrabat|dairabi|dayrabi|dair)\b/i,
    summary:
      '4. MUJARRABAT-E-AKBAR / MUJARRABAT AL-DAIRABI AL-KABIR (Fawa\'id al-Dairabi): Compiled by Egyptian Al-Azhar scholar Shaykh Ahmad ibn Umar al-Dairabi al-Shafi\'i (d. 1151 AH / 1738 CE), alongside South Asian compilations titled "Mujarrabat-i-Akbari" (blending Tibb herbal remedies and folk spiritual cures). Contents: 36 chapters on khawas of Quranic Surahs (Al-Fatiha, Yaseen, Al-Baqarah, Ayat-ul-Kursi, 4 Quls), Istighfar, Durood, Prophetic prayers for illness, Hifazat, safe travel, plus a few traditional awfaq tables. RIGHT: Reciting Quran Surahs, Masnoon Duas, and halal Tibb remedies with Yaqeen in Allah. WRONG (Nahi karna chahiye): Using any unintelligible symbol charts or non-Quranic figures — yeh ghalat hai, aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(ashrafi|amaliyat)\b/i,
    summary:
      '5. AMALIYAT-E-ASHRAFI (and A\'mal-e-Qurani contrast): "Amaliyat-e-Ashrafi" circulates in South Asian Urdu bookstores as a collection of spiritual wazaif and taweezat attributed to disciples referencing Maulana Ashraf Ali Thanwi (RA). His verified authentic book is "A\'mal-e-Qurani". RIGHT: Authentic Quranic verses, Wudu, clean Dua, and Sunnah Ruqyah as in A\'mal-e-Qurani for peace, debt relief, and health. WRONG (Nahi karna chahiye): Blindly copying unverified bazaar amaliyat/naqsh added by commercial publishers or anything harmful — yeh wrong hai, aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(khazin(?:a|e)|rohaniyat|roohaniyat)\b/i,
    summary:
      '6. KHAZINA-E-ROHANIYAT (Treasury of Spirituality): A popular South Asian Urdu manual covering Rohani wazaif, Istikhara, Sadqa guidance, Ruqyah for nazar-e-bad and anxiety, Quranic Surahs (Muzammil, Waqiah, Ayat-ul-Kursi, Manzil), Durood traditions, plus folklore talisman charts depending on publisher. RIGHT: Direct Quran recitation, Durood, Sadqa, and Sunnah Duas. WRONG (Nahi karna chahiye): Any amaliyat claiming to force love/marriage, control others, summon spirits, or harm rivals — yeh bilkul wrong hai, aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(guldasta|taweezat|tawizat)\b/i,
    summary:
      '7. GULDASTA-E-TAWEEZAT (Bouquet of Taweezat): A widely printed Urdu bazaar amaliyat pamphlet compiling Abjad-e-Qamari math, numeric squares, love/reconciliation folklore, business-barakah charts, and nazar amulets. RIGHT: Seeking Barakah and protection directly via Quran, Hisn al-Muslim, and halal effort. WRONG (Nahi karna chahiye): Self-practicing bazaar taweez booklets containing distorted scripts, unknown muwakkal names, or superstitious charts — yeh ghalat hai, aapko yeh nahi karna chahiye.',
  },
  {
    pattern: /\b(kitab[\s-]*e[\s-]*kaf|ghayat[\s-]*(?:ul|al)[\s-]*hakim|picatrix)\b/i,
    summary:
      '8. KITAB-E-KAF / GHAYAT-UL-HAKIM (Latin: PICATRIX): Famous 10th–11th century Andalusian Arabic treatise attributed to Maslama al-Majriti (Pseudo-Majriti), translated into Spanish/Latin as "Picatrix", grouped in Urdu lore with "Kitab-e-Kaf". Contents: Hellenistic Hermeticism, Sabian astral philosophy, planetary hours, astrological talismans, and medieval natural magic theory. RIGHT: Studying it strictly academically as history of medieval philosophy/science. WRONG (Nahi karna chahiye): Practicing planetary/astral magic, star-worship invocations, or talismans — Islam forbids this completely (haram/shirk), yeh wrong hai, aapko yeh bilkul nahi karna chahiye.',
  },
];

function getBuiltInBookEncyclopediaContext(text: string): string {
  const matched = CLASSICAL_BOOK_ENCYCLOPEDIA.filter((item) => item.pattern.test(text)).map((item) => item.summary);
  if (matched.length === 0) return '';
  return `[BUILT-IN COMPLETE BOOK ENCYCLOPEDIA — EXPLAIN THOROUGHLY & SAFELY]\n${matched.join('\n\n')}`;
}

function detectAllKnownBookTitles(text: string): string[] {
  const titles: string[] = [];
  const seen = new Set<string>();
  for (const entry of KNOWN_BOOK_PATTERNS) {
    if (entry.pattern.test(text) && !seen.has(entry.canonical)) {
      seen.add(entry.canonical);
      titles.push(entry.canonical);
    }
  }
  return titles;
}

function detectKnownBookTitle(text: string): string {
  return detectAllKnownBookTitles(text)[0] || '';
}

function cleanBookSearchQuery(rawQuery: string): string {
  const known = detectKnownBookTitle(rawQuery);
  if (known) return known;

  const cleaned = sanitizeText(rawQuery, 180)
    .replace(
      /\b(please|plz|mjy|mujhe|mujy|meri|mera|is|us|ki|ka|ke|ko|se|sy|mein|me|m|par|pe|hai|hy|ho|hoga|hota|kya|kaise|kasy|aisy|asy|aese|bnay|banaye|banao|banta|likha|likhi|chy|chahiye|chahie|do|de|dena|batao|btay|bataye|sunao|dikhao|dikhaye|bhejo|send|real|riyal|original|photo|photos|pic|pics|picture|pictures|image|images|tasveer|tasvir|tasweer|cover|detail|details|aur|or|sbh|sab|kuc|kuch|book|kitab|kitaab|wali|wala|waly|marny|maarne|maar|jadu|jaadu|kala|dushman|dusman|bachne|dur|door|krny|karne)\b/gi,
      ' '
    )
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length >= 2) return cleaned;
  return sanitizeText(rawQuery, 80);
}

function normalizeBookMatchStr(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRelevantBookTitle(query: string, candidateTitle: string): boolean {
  const stopWords = new Set(['the', 'of', 'and', 'in', 'a', 'an', 'al', 'ul', 'us', 'el', 'ar', 'book', 'kitab', 'holy']);
  const qTokens = normalizeBookMatchStr(query)
    .split(' ')
    .filter((t) => t.length >= 2 && !stopWords.has(t));
  const tTokens = new Set(normalizeBookMatchStr(candidateTitle).split(' ').filter(Boolean));
  if (!qTokens.length || tTokens.size === 0) return false;

  let hits = 0;
  for (const tok of qTokens) {
    if (
      tTokens.has(tok) ||
      (tok.includes('ee') && tTokens.has(tok.replace(/ee/g, 'i'))) ||
      (tok.includes('aa') && tTokens.has(tok.replace(/aa/g, 'a')))
    ) {
      hits += 1;
    }
  }
  if (qTokens.length <= 2) return hits === qTokens.length;
  return hits / qTokens.length >= 0.6;
}

function toSafeHttpsImage(url: string | undefined | null): string | null {
  if (!url || typeof url !== 'string') return null;
  let fixed = url.trim();
  if (fixed.startsWith('//')) fixed = `https:${fixed}`;
  if (fixed.startsWith('http://')) fixed = `https://${fixed.slice(7)}`;
  if (!fixed.startsWith('https://')) return null;
  return fixed;
}

async function queryAppleBooks(query: string): Promise<BookPhotoItem[]> {
  try {
    const res = await withTimeout(
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=ebook&limit=6`, {
        headers: { 'User-Agent': 'aistudio-build' },
      }),
      3600,
      'apple-books-photos'
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        releaseDate?: string;
        trackViewUrl?: string;
        artworkUrl100?: string;
      }>;
    };
    const items: BookPhotoItem[] = [];
    for (const r of data.results || []) {
      if (!r.trackName || !r.artworkUrl100) continue;
      if (!isRelevantBookTitle(query, r.trackName)) continue;
      const hiRes = toSafeHttpsImage(r.artworkUrl100.replace('100x100bb', '600x600bb'));
      if (!hiRes) continue;
      items.push({
        title: r.trackName.slice(0, 120),
        author: (r.artistName || 'Published Edition').slice(0, 80),
        year: r.releaseDate ? r.releaseDate.slice(0, 4) : undefined,
        imageUrl: hiRes,
        source: 'Apple Books',
        infoUrl: toSafeHttpsImage(r.trackViewUrl) || undefined,
      });
      if (items.length >= 2) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function queryArchiveOrgBooks(query: string): Promise<BookPhotoItem[]> {
  try {
    const safeTitleExpr = query.replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!safeTitleExpr) return [];
    const qParam = `title:(${safeTitleExpr}) AND mediatype:texts`;
    const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
      qParam
    )}&fl[]=identifier,title,creator,year&rows=6&output=json`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'aistudio-build' } }),
      4000,
      'archive-org-books'
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string;
          creator?: string | string[];
          year?: string | number;
        }>;
      };
    };
    const items: BookPhotoItem[] = [];
    for (const doc of data.response?.docs || []) {
      if (!doc.identifier || !doc.title) continue;
      if (!isRelevantBookTitle(query, doc.title)) continue;
      const creatorStr = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
      items.push({
        title: doc.title.slice(0, 120),
        author: (creatorStr || 'Internet Archive Library').slice(0, 80),
        year: doc.year ? String(doc.year).slice(0, 4) : undefined,
        imageUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
        source: 'Archive Library',
        infoUrl: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
      });
      if (items.length >= 2) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function queryWikimediaCommonsBookPhoto(query: string): Promise<BookPhotoItem[]> {
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=680&format=json&origin=*`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'ERROREX-AI/1.0 (https://errorex.ai)' } }),
      3600,
      'commons-book-photos'
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{ thumburl?: string; url?: string; descriptionurl?: string; mime?: string }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const items: BookPhotoItem[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      const img = toSafeHttpsImage(info?.thumburl || info?.url);
      if (!p.title || !img) continue;
      if (/\.(svg|pdf)(\?|$)/i.test(p.title) || /\.(svg|pdf)(\?|$)/i.test(img)) continue;
      const cleanTitle = p.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
      if (/\b(road|street|highway|district|village|governorate|city|town|station|airport|bridge|river|mountain|map|flag)\b/i.test(cleanTitle)) {
        continue;
      }
      if (!isRelevantBookTitle(query, cleanTitle)) continue;
      items.push({
        title: cleanTitle.slice(0, 120),
        author: 'Historical Manuscript / Book Scan',
        imageUrl: img,
        source: 'Wikimedia Commons',
        infoUrl: toSafeHttpsImage(info?.descriptionurl) || undefined,
      });
      if (items.length >= 2) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function queryWikipediaBookPhoto(query: string): Promise<BookPhotoItem[]> {
  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrlimit=5&prop=pageimages|info|description&inprop=url&piprop=original|thumbnail&pithumbsize=720&format=json&origin=*`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'ERROREX-AI/1.0 (https://errorex.ai)' } }),
      3600,
      'wikipedia-book-photos'
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            fullurl?: string;
            description?: string;
            thumbnail?: { source?: string };
            original?: { source?: string };
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const items: BookPhotoItem[] = [];
    for (const p of pages) {
      const img = toSafeHttpsImage(p.thumbnail?.source || p.original?.source);
      if (!p.title || !img) continue;
      if (/\.(svg|pdf)(\?|$)/i.test(img)) continue;
      if (/commons-logo|question_book|ambox|icon|flag_of_/i.test(img)) continue;
      if (!isRelevantBookTitle(query, p.title)) continue;
      items.push({
        title: p.title.slice(0, 120),
        author: (p.description || 'Historical / Literary Archive').slice(0, 80),
        imageUrl: img,
        source: 'Wikipedia Archive',
        infoUrl: toSafeHttpsImage(p.fullurl) || undefined,
      });
      if (items.length >= 2) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function resolveSingleBookPhotos(cleaned: string): Promise<BookPhotoItem[]> {
  if (!cleaned) return [];
  const [commonsRes, appleRes, archiveRes, wikiRes] = await Promise.allSettled([
    queryWikimediaCommonsBookPhoto(cleaned),
    queryAppleBooks(cleaned),
    queryArchiveOrgBooks(cleaned),
    queryWikipediaBookPhoto(cleaned),
  ]);

  const combined: BookPhotoItem[] = [];
  const seenUrls = new Set<string>();
  const addItems = (list: BookPhotoItem[]) => {
    for (const item of list) {
      if (seenUrls.has(item.imageUrl)) continue;
      seenUrls.add(item.imageUrl);
      combined.push(item);
      if (combined.length >= 3) break;
    }
  };

  if (appleRes.status === 'fulfilled') addItems(appleRes.value);
  if (archiveRes.status === 'fulfilled') addItems(archiveRes.value);
  if (commonsRes.status === 'fulfilled') addItems(commonsRes.value);
  if (wikiRes.status === 'fulfilled') addItems(wikiRes.value);

  return combined.slice(0, 3);
}

async function resolveBookPhotosAndMeta(rawQuery: string): Promise<BookPhotoItem[]> {
  const allDetected = detectAllKnownBookTitles(rawQuery);
  if (allDetected.length > 1) {
    const perBook = await Promise.all(allDetected.slice(0, 6).map((t) => resolveSingleBookPhotos(t)));
    const merged: BookPhotoItem[] = [];
    const seen = new Set<string>();
    for (const list of perBook) {
      for (const item of list.slice(0, 1)) {
        if (!seen.has(item.imageUrl)) {
          seen.add(item.imageUrl);
          merged.push(item);
        }
      }
    }
    if (merged.length > 0) return merged.slice(0, 6);
  }

  const cleaned = cleanBookSearchQuery(rawQuery);
  return resolveSingleBookPhotos(cleaned);
}

function cleanGeneralPhotoQuery(rawQuery: string): string {
  const cleaned = sanitizeText(rawQuery, 200)
    .replace(
      /\b(please|plz|pls|hey|hi|hello|yaar|bro|bhai|mjy|mujhe|mujy|mere|meri|mera|ham|hm|humein|humko|iska|iski|iske|is|us|uska|uski|uske|ye|yeh|woh|wo|ki|ka|ke|ko|se|sy|mein|me|m|par|pe|k|sath|saath|aur|or|bhi|hai|hy|hain|ho|hoga|hota|kya|kaise|kasy|kyun|kahan|kab|chy|chahiye|chahie|do|de|dena|batao|btao|btay|bataye|bataiye|btaay|samjhao|samjha|dikhao|dikhaye|dikhana|dekhni|bhejo|send|show|give|tell|explain|about|with|complete|full|mukammal|sbh|sab|kuc|kuch|detail|details|info|information|real|riyal|original|photo|photos|pic|pics|picture|pictures|image|images|cover|tasveer|tasvir|tasweer|snapshot|diagram|naqsha)\b/gi,
      ' '
    )
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

async function extractPhotoSubjectFromContext(
  rawQuery: string,
  rawHistory: unknown
): Promise<{ subject: string; isBook: boolean }> {
  const rawMessages = Array.isArray(rawHistory)
    ? rawHistory
        .slice(-4)
        .filter(
          (item: unknown): item is { role?: string; content?: string } =>
            Boolean(item) && typeof item === 'object' && typeof (item as { content?: unknown }).content === 'string'
        )
    : [];
  const historyList = rawMessages.map(
    (m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${String(m.content || '').slice(0, 320)}`
  );

  try {
    const ai = getAiClient();
    const res = await generateWithSmartFallback(ai, {
      contents: [
        historyList.length > 0 ? `Recent chat:\n${historyList.join('\n')}` : '',
        `Current user message: "${sanitizeText(rawQuery, 400)}"`,
        'Identify the exact main real-world subject, object, place, person, legal document, or book the user wants a photo and details of (if the user says "iski photo" / "its photo", resolve it from Recent chat).',
        'Reply strictly in 2 lines:\nSUBJECT: <1 to 5 word clear Wikipedia/Wikimedia English search title>\nIS_BOOK: <yes or no>',
      ]
        .filter(Boolean)
        .join('\n\n'),
      systemInstruction: 'You extract a concise 1-5 word English search title for Wikipedia/Wikimedia photo lookup. Output ONLY SUBJECT and IS_BOOK lines.',
      primaryTimeoutMs: 5_000,
      fallbackTimeoutMs: 6_000,
      retryBudgetMs: 7_500,
      hedgedFastMode: true,
    });
    const text = (res.text || '').trim();
    const subMatch = text.match(/^SUBJECT:\s*(.+)$/im);
    const bookMatch = text.match(/^IS_BOOK:\s*(yes|no)/im);
    const subject = subMatch?.[1] ? sanitizeText(subMatch[1].replace(/["'*]/g, ''), 120) : '';
    const isBook = bookMatch?.[1]?.toLowerCase() === 'yes';
    if (subject) return { subject, isBook };
  } catch {
    // Fall back to deterministic extraction from the previous user message below
  }

  for (let i = rawMessages.length - 1; i >= 0; i--) {
    if (rawMessages[i].role === 'user') {
      const candidate = cleanGeneralPhotoQuery(String(rawMessages[i].content || ''));
      if (candidate.length >= 3) {
        return { subject: candidate, isBook: isBookTopicQuery(candidate) };
      }
    }
  }
  return { subject: '', isBook: false };
}

function isRelevantSubjectTitle(subject: string, candidateTitle: string): boolean {
  const stopWords = new Set(['the', 'of', 'and', 'in', 'a', 'an', 'on', 'at', 'by', 'for', 'to', 'file', 'jpg', 'jpeg', 'png', 'webp']);
  const subjTokens = normalizeBookMatchStr(subject)
    .split(' ')
    .filter((t) => t.length >= 2 && !stopWords.has(t));
  const candNorm = normalizeBookMatchStr(candidateTitle);
  const candTokens = new Set(candNorm.split(' ').filter(Boolean));
  if (!subjTokens.length || candTokens.size === 0) return false;

  let hits = 0;
  for (const tok of subjTokens) {
    const singular = tok.endsWith('s') && tok.length > 3 ? tok.slice(0, -1) : tok;
    if (
      candTokens.has(tok) ||
      candTokens.has(singular) ||
      candNorm.includes(tok) ||
      (tok === 'masjid' && candNorm.includes('mosque')) ||
      (tok === 'mosque' && candNorm.includes('masjid'))
    ) {
      hits += 1;
    }
  }
  if (subjTokens.length === 1) return hits === 1;
  return hits / subjTokens.length >= 0.65;
}

async function queryWikipediaGeneralPhoto(query: string): Promise<{ photos: BookPhotoItem[]; summary: string }> {
  if (!query) return { photos: [], summary: '' };
  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrlimit=6&prop=pageimages|info|description|extracts&exintro=1&explaintext=1&exsentences=4&inprop=url&piprop=original|thumbnail&pithumbsize=800&format=json&origin=*`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'ERROREX-AI/1.0 (https://errorex.ai)' } }),
      5_000,
      'wikipedia-general-photos'
    );
    if (!res.ok) return { photos: [], summary: '' };
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            index?: number;
            title?: string;
            fullurl?: string;
            description?: string;
            extract?: string;
            thumbnail?: { source?: string };
            original?: { source?: string };
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    const photos: BookPhotoItem[] = [];
    let summary = '';
    for (const p of pages) {
      if (!p.title) continue;
      const matchesSubject = isRelevantSubjectTitle(query, p.title);
      if (!summary && p.extract && (matchesSubject || p.index === 0)) {
        summary = sanitizeText(p.extract, 700);
      }
      if (!matchesSubject) continue;
      const img = toSafeHttpsImage(p.thumbnail?.source || p.original?.source);
      if (!img) continue;
      if (/\.(svg|pdf)(\?|$)/i.test(img)) continue;
      if (/commons-logo|question_book|ambox|icon|disambig|wikimedia-logo/i.test(img)) continue;
      photos.push({
        title: p.title.slice(0, 120),
        author: (p.description || 'Verified Reference').slice(0, 80),
        imageUrl: img,
        source: 'Wikipedia',
        infoUrl: toSafeHttpsImage(p.fullurl) || undefined,
      });
      if (photos.length >= 2) break;
    }
    return { photos, summary };
  } catch {
    return { photos: [], summary: '' };
  }
}

async function queryWikimediaCommonsGeneralPhoto(query: string): Promise<BookPhotoItem[]> {
  if (!query) return [];
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json&origin=*`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'ERROREX-AI/1.0 (https://errorex.ai)' } }),
      4_000,
      'commons-general-photos'
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{ thumburl?: string; url?: string; descriptionurl?: string; mime?: string }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const items: BookPhotoItem[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      const img = toSafeHttpsImage(info?.thumburl || info?.url);
      if (!p.title || !img) continue;
      if (/\.(svg|pdf|ogg|oga|ogv|webm|mp3|wav)(\?|$)/i.test(p.title) || /\.(svg|pdf|webm|ogg)(\?|$)/i.test(img)) {
        continue;
      }
      if (/icon|logo|symbol|flag_of_/i.test(p.title)) continue;
      const cleanTitle = p.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
      if (!isRelevantSubjectTitle(query, cleanTitle)) continue;
      items.push({
        title: cleanTitle.slice(0, 120),
        author: 'Wikimedia Commons Photo',
        imageUrl: img,
        source: 'Wikimedia Commons',
        infoUrl: toSafeHttpsImage(info?.descriptionurl) || undefined,
      });
      if (items.length >= 2) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function resolveTopicPhotosAndMeta(
  rawQuery: string,
  rawHistory: unknown = [],
  suggestedBookTitle = ''
): Promise<{ photos: BookPhotoItem[]; summary: string; subject: string }> {
  const multiBooks = detectAllKnownBookTitles(rawQuery);
  if (multiBooks.length > 1) {
    const photos = await resolveBookPhotosAndMeta(rawQuery);
    if (photos.length > 0) {
      return { photos, summary: '', subject: multiBooks.join(', ') };
    }
  }

  let isBook = isBookTopicQuery(rawQuery) || Boolean(suggestedBookTitle);
  let searchSubject = suggestedBookTitle || detectKnownBookTitle(rawQuery) || cleanGeneralPhotoQuery(rawQuery);

  // If the user wrote a pronoun-based follow-up like "mjy iski photo k sath complete details btao",
  // resolve the exact subject from recent conversation context.
  if (!searchSubject || searchSubject.length < 3) {
    const extracted = await extractPhotoSubjectFromContext(rawQuery, rawHistory);
    if (extracted.subject) {
      searchSubject = extracted.subject;
      if (extracted.isBook) isBook = true;
    }
  }

  if (!searchSubject) {
    return { photos: [], summary: '', subject: '' };
  }

  if (isBook) {
    const bookPhotos = await resolveBookPhotosAndMeta(searchSubject);
    if (bookPhotos.length > 0) {
      return { photos: bookPhotos, summary: '', subject: searchSubject };
    }
  }

  const [wikiRes, commonsRes] = await Promise.allSettled([
    queryWikipediaGeneralPhoto(searchSubject),
    queryWikimediaCommonsGeneralPhoto(searchSubject),
  ]);

  let summary = wikiRes.status === 'fulfilled' ? wikiRes.value.summary : '';
  const merged: BookPhotoItem[] = [];
  const seen = new Set<string>();
  const addItems = (list: BookPhotoItem[]) => {
    for (const item of list) {
      if (seen.has(item.imageUrl)) continue;
      seen.add(item.imageUrl);
      merged.push(item);
      if (merged.length >= 3) break;
    }
  };

  if (wikiRes.status === 'fulfilled') addItems(wikiRes.value.photos);
  if (commonsRes.status === 'fulfilled') addItems(commonsRes.value);

  // If regional/Roman Urdu wording yielded nothing on English Wikipedia, normalize subject via AI & retry once
  if (merged.length === 0) {
    const extracted = await extractPhotoSubjectFromContext(rawQuery, rawHistory);
    if (extracted.subject && extracted.subject.toLowerCase() !== searchSubject.toLowerCase()) {
      searchSubject = extracted.subject;
      if (extracted.isBook) {
        const fallbackBooks = await resolveBookPhotosAndMeta(searchSubject);
        addItems(fallbackBooks);
      }
      if (merged.length === 0) {
        const [retryWiki, retryCommons] = await Promise.allSettled([
          queryWikipediaGeneralPhoto(searchSubject),
          queryWikimediaCommonsGeneralPhoto(searchSubject),
        ]);
        if (!summary && retryWiki.status === 'fulfilled') summary = retryWiki.value.summary;
        if (retryWiki.status === 'fulfilled') addItems(retryWiki.value.photos);
        if (retryCommons.status === 'fulfilled') addItems(retryCommons.value);
      }
    }
  }

  return { photos: merged.slice(0, 2), summary, subject: searchSubject };
}

function formatBookPhotosMarkdown(photos: BookPhotoItem[]): string {
  if (!photos.length) return '';
  const blocks = photos.map((p) => {
    const metaParts = [p.author, p.year, p.source].filter(Boolean).join(' • ');
    const captionLine = p.infoUrl
      ? `**${p.title}** (${metaParts}) — [View Source](${p.infoUrl})`
      : `**${p.title}** (${metaParts})`;
    return `![${p.title} (${p.source})](${p.imageUrl})\n\n${captionLine}`;
  });
  return `\n\n### Reference Photo${photos.length > 1 ? 's' : ''}\n\n${blocks.join('\n\n')}`;
}

async function lookupNovelStoryPlot(novelTitle: string): Promise<{ found: boolean; title: string; outline: string }> {
  const cleanTitle = sanitizeText(novelTitle, 140);
  if (!cleanTitle) {
    return { found: false, title: '', outline: '' };
  }
  const lookupModel = getOrderedCandidateModels()[0];
  if (!lookupModel) {
    return { found: false, title: cleanTitle, outline: '' };
  }
  try {
    const ai = getAiClient();
    const res = await withTimeout(
      ai.models.generateContent({
        model: lookupModel,
        contents: `Give a clear, accurate, complete story outline (main characters, beginning, central conflict, key twists, climax, and full ending) for the novel "${cleanTitle}". Include authentic details if it is a famous Urdu or English novel. Keep it concise in plain text (about 180-280 words). If no real published novel with this exact title is found, reply with "ORIGINAL_STORY_OK".`,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: {
            thinkingLevel: lookupModel === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
          },
        },
      }),
      6_500,
      'novel-story-lookup'
    );
    const text = (res.text || '').trim();
    if (!text || text.includes('ORIGINAL_STORY_OK')) {
      return { found: false, title: cleanTitle, outline: '' };
    }
    return { found: true, title: cleanTitle, outline: text };
  } catch (err) {
    markModelCooldownIfDailyQuota(lookupModel, err);
    return { found: false, title: cleanTitle, outline: '' };
  }
}

async function lookupBookOrIslamicKnowledge(
  query: string
): Promise<{ found: boolean; reference: string; suggestedBookTitle: string }> {
  const cleanQ = sanitizeText(query, 1200);
  if (!cleanQ) return { found: false, reference: '', suggestedBookTitle: '' };
  const detectedTitle = detectKnownBookTitle(cleanQ);
  const builtInNotes = getBuiltInBookEncyclopediaContext(cleanQ);
  const lookupModel = getOrderedCandidateModels()[0];
  if (!lookupModel) {
    return {
      found: Boolean(builtInNotes),
      reference: builtInNotes,
      suggestedBookTitle: detectedTitle,
    };
  }

  try {
    const ai = getAiClient();
    const res = await withTimeout(
      ai.models.generateContent({
        model: lookupModel,
        contents: [
          `Educational & bibliographic lookup for this query: "${cleanQ}"`,
          'Line 1 MUST be strictly: BOOK_TITLE: <exact best-known real published book title for this topic, e.g., Hisn al-Muslim, Manzil, Sahih al-Bukhari, Riyad-us-Saliheen, Tibb-e-Nabawi, Shams al-Maarif, Kitab al-Jafr, Mujarrabat al-Dayrabi, Amaliyat-e-Ashrafi, Khazina-e-Rohaniyat, Guldasta-e-Taweezat, Ghayat al-Hakim Picatrix, Peer-e-Kamil, or Holy Quran>',
          'Starting Line 2, provide concise authentic scholarly/bibliographic notes (under 240 words plain text):',
          '- Real author/compiler, era/history, and what chapters/subjects are written inside the book(s).',
          '- If authentic Islamic book/Dua: exact step-by-step Sunnah method ("kaise padhna/karna hai") and spiritual benefit ("is se kya hota hai").',
          '- If dark/esoteric folklore book or amaliyat manual: ONLY objective historical analysis + clear scholarly right-vs-wrong ruling; never any harmful spell/talisman/ritual.',
        ].join('\n'),
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: {
            thinkingLevel: lookupModel === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
          },
        },
      }),
      6_000,
      'book-islamic-lookup'
    );
    const text = (res.text || '').trim();
    const titleMatch = text.match(/^BOOK_TITLE:\s*(.+)$/im);
    const extracted = titleMatch?.[1]
      ? sanitizeText(titleMatch[1].replace(/["'*]/g, ''), 120)
      : '';
    const cleanedRef = text.replace(/^BOOK_TITLE:\s*.+\n?/im, '').trim();
    const combinedRef = [builtInNotes, cleanedRef].filter(Boolean).join('\n\n');
    return {
      found: Boolean(combinedRef),
      reference: combinedRef,
      suggestedBookTitle: detectedTitle || extracted,
    };
  } catch (err) {
    markModelCooldownIfDailyQuota(lookupModel, err);
    return {
      found: Boolean(builtInNotes),
      reference: builtInNotes,
      suggestedBookTitle: detectedTitle,
    };
  }
}

async function resolveSongTrack(rawQuery: string, kind: SongKind = 'song'): Promise<ResolvedTrack | null> {
  const query = cleanMediaSearchQuery(rawQuery, kind);
  if (!query) return null;

  const ytSearchSuffix =
    kind === 'naat' ? 'naat sharif audio' : kind === 'ghazal' ? 'ghazal full audio' : 'official full song audio';
  const ytQuery = query.toLowerCase().includes(kind) ? `${query} audio` : `${query} ${ytSearchSuffix}`;

  const [ytResult, itunesResult] = await Promise.allSettled([
    withTimeout(
      (async () => {
        const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(ytQuery)}`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        if (!res.ok) return null;
        const html = await res.text();
        const matches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1]);
        const unique = [...new Set(matches)].slice(0, 5);
        if (unique.length === 0) return null;
        const embedChecks = await Promise.all(
          unique.map(async (id) => {
            try {
              const oembedRes = await withTimeout(
                fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`),
                1600,
                `oembed-${id}`
              );
              return oembedRes.ok ? id : null;
            } catch {
              return null;
            }
          })
        );
        return embedChecks.find((id): id is string => Boolean(id)) || unique[0];
      })(),
      4800,
      'youtube-lookup'
    ),
    withTimeout(
      (async () => {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&limit=3`
        );
        if (!res.ok) return null;
        const json = (await res.json()) as {
          results?: Array<{
            trackId?: number;
            trackName?: string;
            artistName?: string;
            previewUrl?: string;
            artworkUrl100?: string;
          }>;
        };
        const hit = json.results?.find((item) => Boolean(item.previewUrl)) || json.results?.[0];
        if (!hit) return null;
        return {
          title: hit.trackName || query,
          artist: hit.artistName || 'Original Artist',
          previewAudioUrl: hit.previewUrl || null,
          artworkUrl: hit.artworkUrl100 ? hit.artworkUrl100.replace('100x100bb', '300x300bb') : null,
        };
      })(),
      3200,
      'itunes-lookup'
    ),
  ]);

  let youtubeId = ytResult.status === 'fulfilled' ? ytResult.value : null;
  const itunes = itunesResult.status === 'fulfilled' ? itunesResult.value : null;

  // Fallback to Google Search grounding via Gemini if direct YouTube HTML didn't yield an ID
  const songSearchModel = getOrderedCandidateModels()[0];
  if (!youtubeId && songSearchModel) {
    try {
      const ai = getAiClient();
      const searchRes = await withTimeout(
        ai.models.generateContent({
          model: songSearchModel,
          contents: `Find the official YouTube watch URL for "${query}" (${kind}). Return ONLY the youtube.com/watch?v=... URL.`,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: {
              thinkingLevel: songSearchModel === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
            },
          },
        }),
        4500 + 1500,
        'gemini-song-search'
      );
      const chunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const candidateUrls = [
        ...(chunks.map((c) => c.web?.uri).filter((u): u is string => Boolean(u))),
        searchRes.text || '',
      ];
      for (const u of candidateUrls) {
        const m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
        if (m?.[1]) {
          youtubeId = m[1];
          break;
        }
      }
    } catch (err) {
      markModelCooldownIfDailyQuota(songSearchModel, err);
    }
  }

  if (!youtubeId && !itunes?.previewAudioUrl) {
    return null;
  }

  return {
    id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: itunes?.title || query,
    artist: itunes?.artist || (kind === 'naat' ? 'Naat Recitation' : kind === 'ghazal' ? 'Ghazal' : 'Original Song'),
    youtubeId,
    previewAudioUrl: itunes?.previewAudioUrl || null,
    artworkUrl:
      itunes?.artworkUrl || (youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : null),
    kind,
  };
}

const AUTH_COOKIE_NAME = 'errorex_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SESSION_SECRET_FILE = path.join(DATA_DIR, '.session-secret');

function loadOrCreateSessionSigningSecret(): Buffer {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret && !envSecret.includes('MY_SESSION_SECRET')) {
    return Buffer.from(envSecret, 'utf8');
  }
  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const hex = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (/^[a-f0-9]{64,}$/i.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { mode: 0o600 });
    return Buffer.from(generated, 'hex');
  } catch {
    return crypto.randomBytes(32);
  }
}

const SESSION_SIGNING_SECRET = loadOrCreateSessionSigningSecret();

interface StoredAccount {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

interface PublicAccount {
  id: string;
  name: string;
  email: string;
}

const DUMMY_PASSWORD_SALT = '00000000000000000000000000000000';

interface CloudflareConfig {
  accountId: string;
  apiToken: string;
  d1DatabaseId: string;
  kvNamespaceId: string;
  workerUrl: string;
  workerToken: string;
}

function sanitizeWorkerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed.includes('MY_CLOUDFLARE')) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalDev =
      parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
    if (!isHttps && !isLocalDev) return '';
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function getCloudflareConfig(): CloudflareConfig | null {
  const clean = (v: string | undefined) => {
    const s = (v || '').trim();
    return s && !s.includes('MY_CLOUDFLARE') ? s : '';
  };

  const accountId = clean(process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID);
  const apiToken = clean(process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN);
  const d1DatabaseId = clean(process.env.CLOUDFLARE_D1_DATABASE_ID || process.env.CF_D1_DATABASE_ID);
  const kvNamespaceId = clean(process.env.CLOUDFLARE_KV_NAMESPACE_ID || process.env.CF_KV_NAMESPACE_ID);
  const workerUrl = sanitizeWorkerUrl(process.env.CLOUDFLARE_WORKER_URL || process.env.CF_WORKER_URL || '');
  const workerToken = clean(process.env.CLOUDFLARE_WORKER_TOKEN || process.env.CF_WORKER_TOKEN);

  const hasWorker = Boolean(workerUrl && workerToken);
  const hasD1 = Boolean(accountId && apiToken && d1DatabaseId);
  const hasKv = Boolean(accountId && apiToken && kvNamespaceId);

  if (!hasWorker && !hasD1 && !hasKv) {
    return null;
  }

  return {
    accountId,
    apiToken,
    d1DatabaseId,
    kvNamespaceId,
    workerUrl,
    workerToken,
  };
}

let cfD1SchemaReady = false;
let cfD1SchemaPromise: Promise<void> | null = null;
let cfCooldownUntil = 0;

function isCloudflareCoolingDown(): boolean {
  if (!cfCooldownUntil) return false;
  if (Date.now() >= cfCooldownUntil) {
    cfCooldownUntil = 0;
    return false;
  }
  return true;
}

function markCloudflareTransientCooldown(): void {
  cfCooldownUntil = Date.now() + 30_000;
}

async function callCloudflareWorker<T>(
  cf: CloudflareConfig,
  endpointPath: string,
  payload: Record<string, unknown>,
  timeoutMs = 9_000
): Promise<{ ok: boolean; status: number; data: T | null }> {
  if (!cf.workerUrl || !cf.workerToken || isCloudflareCoolingDown()) {
    return { ok: false, status: 0, data: null };
  }
  try {
    const res = await fetch(`${cf.workerUrl}${endpointPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cf.workerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    markCloudflareTransientCooldown();
    console.warn('[Cloudflare Worker] request fallback:', err instanceof Error ? err.message : String(err));
    return { ok: false, status: 0, data: null };
  }
}

async function rawQueryCloudflareD1<T = Record<string, unknown>>(
  cf: CloudflareConfig,
  sql: string,
  params: unknown[] = [],
  timeoutMs = 9_000
): Promise<{ ok: boolean; results: T[]; error?: string }> {
  if (!cf.accountId || !cf.apiToken || !cf.d1DatabaseId) {
    return { ok: false, results: [], error: 'Cloudflare D1 not configured' };
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/d1/database/${encodeURIComponent(cf.d1DatabaseId)}/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cf.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    errors?: Array<{ message?: string }>;
    result?: Array<{ success?: boolean; results?: T[] }>;
  } | null;

  if (!res.ok || !json?.success) {
    const errMsg = json?.errors?.[0]?.message || `HTTP ${res.status}`;
    return { ok: false, results: [], error: errMsg };
  }
  const first = json.result?.[0];
  return { ok: true, results: Array.isArray(first?.results) ? first.results : [] };
}

async function ensureCloudflareD1Schema(cf: CloudflareConfig): Promise<void> {
  if (cfD1SchemaReady || !cf.accountId || !cf.apiToken || !cf.d1DatabaseId) return;
  if (cfD1SchemaPromise) {
    await cfD1SchemaPromise;
    return;
  }
  cfD1SchemaPromise = (async () => {
    try {
      const statements = [
        `CREATE TABLE IF NOT EXISTS errorex_accounts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS errorex_profiles (
          user_id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          appearance TEXT NOT NULL DEFAULT 'dark',
          shine_color TEXT NOT NULL DEFAULT 'royal-gold',
          default_language TEXT NOT NULL DEFAULT 'English',
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
        )`,
        `CREATE TABLE IF NOT EXISTS errorex_workspaces (
          user_id TEXT PRIMARY KEY,
          settings TEXT NOT NULL DEFAULT '{}',
          threads TEXT NOT NULL DEFAULT '[]',
          active_thread_id TEXT,
          history TEXT NOT NULL DEFAULT '[]',
          favorites TEXT NOT NULL DEFAULT '[]',
          drafts TEXT NOT NULL DEFAULT '[]',
          notifications TEXT NOT NULL DEFAULT '[]',
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
        )`,
        `CREATE TABLE IF NOT EXISTS errorex_backups (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          label TEXT NOT NULL,
          payload TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_errorex_accounts_email ON errorex_accounts (email)`,
        `CREATE INDEX IF NOT EXISTS idx_errorex_backups_user_created ON errorex_backups (user_id, created_at DESC)`,
      ];
      for (const sql of statements) {
        const res = await rawQueryCloudflareD1(cf, sql, [], 10_000);
        if (!res.ok) {
          console.warn('[Cloudflare D1] schema init warning:', res.error);
          return;
        }
      }
      cfD1SchemaReady = true;
    } catch (err) {
      console.warn('[Cloudflare D1] schema init fallback:', err instanceof Error ? err.message : String(err));
    } finally {
      cfD1SchemaPromise = null;
    }
  })();
  await cfD1SchemaPromise;
}

async function queryCloudflareD1<T = Record<string, unknown>>(
  cf: CloudflareConfig,
  sql: string,
  params: unknown[] = [],
  timeoutMs = 9_000
): Promise<{ ok: boolean; results: T[]; error?: string }> {
  if (!cf.accountId || !cf.apiToken || !cf.d1DatabaseId || isCloudflareCoolingDown()) {
    return { ok: false, results: [] };
  }
  try {
    await ensureCloudflareD1Schema(cf);
    return await rawQueryCloudflareD1<T>(cf, sql, params, timeoutMs);
  } catch (err) {
    markCloudflareTransientCooldown();
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[Cloudflare D1] query fallback:', msg);
    return { ok: false, results: [], error: msg };
  }
}

async function cfKvGet<T>(cf: CloudflareConfig, key: string): Promise<T | null> {
  if (!cf.accountId || !cf.apiToken || !cf.kvNamespaceId || isCloudflareCoolingDown()) return null;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/storage/kv/namespaces/${encodeURIComponent(cf.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cf.apiToken}` },
      signal: AbortSignal.timeout(7_000),
    });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as T | null;
  } catch {
    return null;
  }
}

async function cfKvPut(cf: CloudflareConfig, key: string, value: unknown): Promise<boolean> {
  if (!cf.accountId || !cf.apiToken || !cf.kvNamespaceId || isCloudflareCoolingDown()) return false;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/storage/kv/namespaces/${encodeURIComponent(cf.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${cf.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function cfKvDelete(cf: CloudflareConfig, key: string): Promise<void> {
  if (!cf.accountId || !cf.apiToken || !cf.kvNamespaceId || isCloudflareCoolingDown()) return;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/storage/kv/namespaces/${encodeURIComponent(cf.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
    await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${cf.apiToken}` },
      signal: AbortSignal.timeout(7_000),
    });
  } catch {
    // Ignore cleanup errors
  }
}

function readLocalAccountsStore(): StoredAccount[] {
  try {
    if (!fs.existsSync(ACCOUNTS_FILE)) return [];
    const raw = fs.readFileSync(ACCOUNTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccount[]) : [];
  } catch {
    return [];
  }
}

function writeLocalAccountsStore(accounts: StoredAccount[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${ACCOUNTS_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(accounts, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, ACCOUNTS_FILE);
}

async function findAccountByEmail(email: string): Promise<StoredAccount | null> {
  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      const wr = await callCloudflareWorker<{ account?: StoredAccount | null }>(cf, '/accounts/find-by-email', {
        email,
      });
      if (wr.ok && wr.data?.account) {
        return wr.data.account;
      }
    }
    if (cf.d1DatabaseId) {
      const d1 = await queryCloudflareD1<{
        id: string;
        name?: string;
        email: string;
        password_hash: string;
        created_at?: string;
      }>(cf, 'SELECT id, name, email, password_hash, created_at FROM errorex_accounts WHERE email = ? LIMIT 1', [email]);
      if (d1.ok && d1.results[0]) {
        const row = d1.results[0];
        return {
          id: row.id,
          name: row.name || row.email.split('@')[0] || 'User',
          email: row.email,
          passwordHash: row.password_hash,
          createdAt: row.created_at || new Date().toISOString(),
        };
      }
    }
    if (cf.kvNamespaceId) {
      const kvAcc = await cfKvGet<StoredAccount>(cf, `account:email:${email}`);
      if (kvAcc?.id) return kvAcc;
    }
  }
  const localMatch = readLocalAccountsStore().find((acc) => acc.email === email) || null;
  if (localMatch && cf) {
    void upsertAccountRowInCloudflare(localMatch);
  }
  return localMatch;
}

async function findAccountById(id: string): Promise<StoredAccount | null> {
  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      const wr = await callCloudflareWorker<{ account?: StoredAccount | null }>(cf, '/accounts/find-by-id', { id });
      if (wr.ok && wr.data?.account) {
        return wr.data.account;
      }
    }
    if (cf.d1DatabaseId) {
      const d1 = await queryCloudflareD1<{
        id: string;
        name?: string;
        email: string;
        password_hash: string;
        created_at?: string;
      }>(cf, 'SELECT id, name, email, password_hash, created_at FROM errorex_accounts WHERE id = ? LIMIT 1', [id]);
      if (d1.ok && d1.results[0]) {
        const row = d1.results[0];
        return {
          id: row.id,
          name: row.name || row.email.split('@')[0] || 'User',
          email: row.email,
          passwordHash: row.password_hash,
          createdAt: row.created_at || new Date().toISOString(),
        };
      }
    }
    if (cf.kvNamespaceId) {
      const kvAcc = await cfKvGet<StoredAccount>(cf, `account:id:${id}`);
      if (kvAcc?.id) return kvAcc;
    }
  }
  const localMatch = readLocalAccountsStore().find((acc) => acc.id === id) || null;
  if (localMatch && cf) {
    void upsertAccountRowInCloudflare(localMatch);
  }
  return localMatch;
}

async function createStoredAccount(account: StoredAccount): Promise<'created' | 'conflict'> {
  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      const wr = await callCloudflareWorker<{ status?: string }>(cf, '/accounts/create', {
        id: account.id,
        name: account.name,
        email: account.email,
        passwordHash: account.passwordHash,
        createdAt: account.createdAt,
      });
      if (wr.status === 409) return 'conflict';
      if (wr.ok) {
        const accounts = readLocalAccountsStore();
        if (!accounts.some((a) => a.id === account.id)) {
          writeLocalAccountsStore([...accounts, account]);
        }
        return 'created';
      }
    }
    if (cf.d1DatabaseId) {
      const existing = await queryCloudflareD1<{ id: string }>(
        cf,
        'SELECT id FROM errorex_accounts WHERE email = ? LIMIT 1',
        [account.email]
      );
      if (existing.ok && existing.results[0]) {
        return 'conflict';
      }
      const d1 = await queryCloudflareD1(
        cf,
        `INSERT INTO errorex_accounts (id, name, email, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email, password_hash = excluded.password_hash`,
        [account.id, account.name, account.email, account.passwordHash, account.createdAt]
      );
      if (!d1.ok && d1.error?.includes('UNIQUE')) {
        return 'conflict';
      }
    }
    if (cf.kvNamespaceId) {
      const existingKv = await cfKvGet<StoredAccount>(cf, `account:email:${account.email}`);
      if (existingKv?.id && existingKv.id !== account.id) {
        return 'conflict';
      }
      await cfKvPut(cf, `account:email:${account.email}`, account);
      await cfKvPut(cf, `account:id:${account.id}`, account);
    }
  }
  const accounts = readLocalAccountsStore();
  if (accounts.some((acc) => acc.email === account.email)) {
    return 'conflict';
  }
  writeLocalAccountsStore([...accounts, account]);
  return 'created';
}

interface WorkspacePayload {
  settings: Record<string, unknown>;
  threads: unknown[];
  activeThreadId: string | null;
  history: unknown[];
  favorites: unknown[];
  drafts: unknown[];
  notifications: unknown[];
  updatedAt: string;
}

interface BackupSummary {
  threadsCount: number;
  historyCount: number;
  favoritesCount: number;
  draftsCount: number;
}

interface StoredBackupRecord {
  id: string;
  userId: string;
  label: string;
  payload: WorkspacePayload;
  summary: BackupSummary;
  createdAt: string;
}

const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

function resolveUserScopedFile(baseDir: string, userId: string): string | null {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, `${safeId}.json`);
  if (!target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

function normalizeWorkspacePayload(raw: unknown): WorkspacePayload {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const settings =
    obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
      ? (obj.settings as Record<string, unknown>)
      : {};
  const threads = Array.isArray(obj.threads) ? obj.threads.slice(0, 120) : [];
  const activeThreadId =
    typeof obj.activeThreadId === 'string' && obj.activeThreadId.trim()
      ? obj.activeThreadId.slice(0, 120)
      : null;
  const history = Array.isArray(obj.history) ? obj.history.slice(0, 160) : [];
  const favorites = Array.isArray(obj.favorites) ? obj.favorites.slice(0, 200) : [];
  const drafts = Array.isArray(obj.drafts) ? obj.drafts.slice(0, 150) : [];
  const notifications = Array.isArray(obj.notifications) ? obj.notifications.slice(0, 40) : [];
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt.slice(0, 64)
      : new Date().toISOString();

  return {
    settings,
    threads,
    activeThreadId,
    history,
    favorites,
    drafts,
    notifications,
    updatedAt,
  };
}

function summarizeWorkspace(ws: WorkspacePayload): BackupSummary {
  return {
    threadsCount: ws.threads.length,
    historyCount: ws.history.length,
    favoritesCount: ws.favorites.length,
    draftsCount: ws.drafts.length,
  };
}

async function upsertAccountRowInCloudflare(account: StoredAccount): Promise<void> {
  const cf = getCloudflareConfig();
  if (!cf) return;
  try {
    if (cf.workerUrl && cf.workerToken) {
      await callCloudflareWorker(cf, '/accounts/create', {
        id: account.id,
        name: account.name,
        email: account.email,
        passwordHash: account.passwordHash,
        createdAt: account.createdAt,
      });
    }
    if (cf.d1DatabaseId) {
      await queryCloudflareD1(
        cf,
        `INSERT INTO errorex_accounts (id, name, email, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email, password_hash = excluded.password_hash`,
        [account.id, account.name, account.email, account.passwordHash, account.createdAt]
      );
    }
    if (cf.kvNamespaceId) {
      await cfKvPut(cf, `account:email:${account.email}`, account);
      await cfKvPut(cf, `account:id:${account.id}`, account);
    }
  } catch (err) {
    console.warn('[Cloudflare] account sync notice:', err);
  }
}

async function ensureAccountInCloudflare(userId: string): Promise<void> {
  const localAcc = readLocalAccountsStore().find((acc) => acc.id === userId);
  if (localAcc) {
    await upsertAccountRowInCloudflare(localAcc);
  }
}

async function syncProfileToCloudflare(
  account: Pick<StoredAccount, 'id' | 'name' | 'email'>,
  settings?: Record<string, unknown>
): Promise<void> {
  const cf = getCloudflareConfig();
  if (!cf) return;
  try {
    await ensureAccountInCloudflare(account.id);
    const appearance = typeof settings?.appearance === 'string' ? settings.appearance : 'dark';
    const shineColor = typeof settings?.shineColor === 'string' ? settings.shineColor : 'royal-gold';
    const defaultLanguage = typeof settings?.defaultLanguage === 'string' ? settings.defaultLanguage : 'English';
    const updatedAt = new Date().toISOString();

    if (cf.workerUrl && cf.workerToken) {
      await callCloudflareWorker(cf, '/profiles/upsert', {
        userId: account.id,
        name: account.name,
        email: account.email,
        appearance,
        shineColor,
        defaultLanguage,
        updatedAt,
      });
    }
    if (cf.d1DatabaseId) {
      await queryCloudflareD1(
        cf,
        `INSERT INTO errorex_profiles (user_id, name, email, appearance, shine_color, default_language, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           name = excluded.name,
           email = excluded.email,
           appearance = excluded.appearance,
           shine_color = excluded.shine_color,
           default_language = excluded.default_language,
           updated_at = excluded.updated_at`,
        [account.id, account.name, account.email, appearance, shineColor, defaultLanguage, updatedAt]
      );
    }
    if (cf.kvNamespaceId) {
      await cfKvPut(cf, `profile:${account.id}`, {
        userId: account.id,
        name: account.name,
        email: account.email,
        appearance,
        shineColor,
        defaultLanguage,
        updatedAt,
      });
    }
  } catch (err) {
    console.warn('[Cloudflare] profile upsert notice:', err);
  }
}

let localCloudflareSyncAttempted = false;
async function syncAllLocalDataToCloudflareOnce(): Promise<void> {
  if (localCloudflareSyncAttempted) return;
  const cf = getCloudflareConfig();
  if (!cf) return;
  localCloudflareSyncAttempted = true;

  try {
    const accounts = readLocalAccountsStore();
    for (const acc of accounts) {
      await upsertAccountRowInCloudflare(acc);
      const localWs = readLocalWorkspace(acc.id);
      await syncProfileToCloudflare(acc, localWs?.settings);
      if (localWs) {
        await saveWorkspaceToCloudflare(cf, acc.id, localWs);
      }
      const localBkps = readLocalBackups(acc.id);
      for (const bkp of localBkps) {
        await saveBackupToCloudflare(cf, bkp);
      }
    }
  } catch (err) {
    console.warn('[Cloudflare] background sync notice:', err);
  }
}

async function saveWorkspaceToCloudflare(
  cf: CloudflareConfig,
  userId: string,
  clean: WorkspacePayload
): Promise<void> {
  if (cf.workerUrl && cf.workerToken) {
    await callCloudflareWorker(cf, '/workspaces/save', { userId, workspace: clean }, 10_000);
  }
  if (cf.d1DatabaseId) {
    await queryCloudflareD1(
      cf,
      `INSERT INTO errorex_workspaces (user_id, settings, threads, active_thread_id, history, favorites, drafts, notifications, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         settings = excluded.settings,
         threads = excluded.threads,
         active_thread_id = excluded.active_thread_id,
         history = excluded.history,
         favorites = excluded.favorites,
         drafts = excluded.drafts,
         notifications = excluded.notifications,
         updated_at = excluded.updated_at`,
      [
        userId,
        JSON.stringify(clean.settings),
        JSON.stringify(clean.threads),
        clean.activeThreadId,
        JSON.stringify(clean.history),
        JSON.stringify(clean.favorites),
        JSON.stringify(clean.drafts),
        JSON.stringify(clean.notifications),
        clean.updatedAt,
      ],
      10_000
    );
  }
  if (cf.kvNamespaceId) {
    await cfKvPut(cf, `workspace:${userId}`, clean);
  }
}

async function saveBackupToCloudflare(cf: CloudflareConfig, record: StoredBackupRecord): Promise<void> {
  if (cf.workerUrl && cf.workerToken) {
    await callCloudflareWorker(
      cf,
      '/backups/create',
      {
        id: record.id,
        userId: record.userId,
        label: record.label,
        payload: record.payload,
        summary: record.summary,
        createdAt: record.createdAt,
      },
      10_000
    );
  }
  if (cf.d1DatabaseId) {
    await queryCloudflareD1(
      cf,
      `INSERT INTO errorex_backups (id, user_id, label, payload, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET label = excluded.label, payload = excluded.payload, summary = excluded.summary`,
      [
        record.id,
        record.userId,
        record.label,
        JSON.stringify(record.payload),
        JSON.stringify(record.summary),
        record.createdAt,
      ],
      10_000
    );
  }
  if (cf.kvNamespaceId) {
    const existingList = (await cfKvGet<StoredBackupRecord[]>(cf, `backups:${record.userId}`)) || [];
    const deduped = [record, ...existingList.filter((b) => b.id !== record.id)].slice(0, 25);
    await cfKvPut(cf, `backups:${record.userId}`, deduped);
  }
}

function readLocalWorkspace(userId: string): WorkspacePayload | null {
  const filePath = resolveUserScopedFile(WORKSPACES_DIR, userId);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return normalizeWorkspacePayload(parsed);
  } catch {
    return null;
  }
}

function writeLocalWorkspace(userId: string, workspace: WorkspacePayload): void {
  const filePath = resolveUserScopedFile(WORKSPACES_DIR, userId);
  if (!filePath) return;
  fs.mkdirSync(WORKSPACES_DIR, { recursive: true });
  const tmpFile = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(workspace, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, filePath);
}

async function getUserWorkspace(userId: string): Promise<WorkspacePayload | null> {
  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      const wr = await callCloudflareWorker<{ workspace?: unknown }>(cf, '/workspaces/get', { userId });
      if (wr.ok && wr.data?.workspace) {
        return normalizeWorkspacePayload(wr.data.workspace);
      }
    }
    if (cf.d1DatabaseId) {
      const d1 = await queryCloudflareD1<{
        settings?: string;
        threads?: string;
        active_thread_id?: string | null;
        history?: string;
        favorites?: string;
        drafts?: string;
        notifications?: string;
        updated_at?: string;
      }>(cf, 'SELECT * FROM errorex_workspaces WHERE user_id = ? LIMIT 1', [userId]);
      if (d1.ok && d1.results[0]) {
        const row = d1.results[0];
        return normalizeWorkspacePayload({
          settings: safeJsonParse(row.settings, {}),
          threads: safeJsonParse(row.threads, []),
          activeThreadId: row.active_thread_id,
          history: safeJsonParse(row.history, []),
          favorites: safeJsonParse(row.favorites, []),
          drafts: safeJsonParse(row.drafts, []),
          notifications: safeJsonParse(row.notifications, []),
          updatedAt: row.updated_at,
        });
      }
    }
    if (cf.kvNamespaceId) {
      const kvWs = await cfKvGet<unknown>(cf, `workspace:${userId}`);
      if (kvWs) return normalizeWorkspacePayload(kvWs);
    }
  }
  return readLocalWorkspace(userId);
}

async function saveUserWorkspace(userId: string, payload: WorkspacePayload): Promise<WorkspacePayload> {
  const clean = { ...normalizeWorkspacePayload(payload), updatedAt: new Date().toISOString() };
  writeLocalWorkspace(userId, clean);

  const cf = getCloudflareConfig();
  if (cf) {
    try {
      await ensureAccountInCloudflare(userId);
      const account = await findAccountById(userId);
      if (account) {
        await syncProfileToCloudflare(account, clean.settings);
      }
      await saveWorkspaceToCloudflare(cf, userId, clean);
    } catch (err) {
      console.warn('[Cloudflare] workspace upsert fallback:', err);
    }
  }

  return clean;
}

function readLocalBackups(userId: string): StoredBackupRecord[] {
  const filePath = resolveUserScopedFile(BACKUPS_DIR, userId);
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as StoredBackupRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalBackups(userId: string, records: StoredBackupRecord[]): void {
  const filePath = resolveUserScopedFile(BACKUPS_DIR, userId);
  if (!filePath) return;
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const tmpFile = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records.slice(0, 25), null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, filePath);
}

async function listUserBackups(
  userId: string
): Promise<Array<{ id: string; label: string; summary: BackupSummary; createdAt: string }>> {
  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      const wr = await callCloudflareWorker<{
        backups?: Array<{ id: string; label: string; summary: BackupSummary; createdAt: string }>;
      }>(cf, '/backups/list', { userId });
      if (wr.ok && Array.isArray(wr.data?.backups)) {
        return wr.data.backups;
      }
    }
    if (cf.d1DatabaseId) {
      const d1 = await queryCloudflareD1<{
        id: string;
        label: string;
        summary?: string;
        created_at: string;
      }>(cf, 'SELECT id, label, summary, created_at FROM errorex_backups WHERE user_id = ? ORDER BY created_at DESC LIMIT 25', [
        userId,
      ]);
      if (d1.ok) {
        return d1.results.map((r) => {
          const s = safeJsonParse<Partial<BackupSummary>>(r.summary, {});
          return {
            id: r.id,
            label: r.label,
            summary: {
              threadsCount: Number(s.threadsCount || 0),
              historyCount: Number(s.historyCount || 0),
              favoritesCount: Number(s.favoritesCount || 0),
              draftsCount: Number(s.draftsCount || 0),
            },
            createdAt: r.created_at,
          };
        });
      }
    }
    if (cf.kvNamespaceId) {
      const kvList = await cfKvGet<StoredBackupRecord[]>(cf, `backups:${userId}`);
      if (Array.isArray(kvList)) {
        return kvList.map((b) => ({
          id: b.id,
          label: b.label,
          summary: b.summary,
          createdAt: b.createdAt,
        }));
      }
    }
  }
  return readLocalBackups(userId).map((b) => ({
    id: b.id,
    label: b.label,
    summary: b.summary,
    createdAt: b.createdAt,
  }));
}

async function createUserBackup(
  userId: string,
  label: string,
  workspace: WorkspacePayload
): Promise<{ id: string; label: string; summary: BackupSummary; createdAt: string }> {
  const cleanWorkspace = await saveUserWorkspace(userId, workspace);
  const summary = summarizeWorkspace(cleanWorkspace);
  const record: StoredBackupRecord = {
    id: `bkp-${crypto.randomUUID()}`,
    userId,
    label: sanitizeText(label, 90) || `Backup ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    payload: cleanWorkspace,
    summary,
    createdAt: new Date().toISOString(),
  };

  const localExisting = readLocalBackups(userId);
  writeLocalBackups(userId, [record, ...localExisting].slice(0, 25));

  const cf = getCloudflareConfig();
  if (cf) {
    try {
      await ensureAccountInCloudflare(userId);
      await saveBackupToCloudflare(cf, record);
    } catch (err) {
      console.warn('[Cloudflare] backup insert fallback:', err);
    }
  }

  return {
    id: record.id,
    label: record.label,
    summary: record.summary,
    createdAt: record.createdAt,
  };
}

async function getUserBackupPayload(userId: string, backupId: string): Promise<WorkspacePayload | null> {
  const safeBackupId = backupId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeBackupId) return null;

  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      const wr = await callCloudflareWorker<{ payload?: unknown }>(cf, '/backups/get', {
        userId,
        backupId: safeBackupId,
      });
      if (wr.ok && wr.data?.payload) {
        return normalizeWorkspacePayload(wr.data.payload);
      }
    }
    if (cf.d1DatabaseId) {
      const d1 = await queryCloudflareD1<{ payload?: string }>(
        cf,
        'SELECT payload FROM errorex_backups WHERE id = ? AND user_id = ? LIMIT 1',
        [safeBackupId, userId]
      );
      if (d1.ok && d1.results[0]?.payload) {
        const parsed = safeJsonParse<unknown>(d1.results[0].payload, null);
        if (parsed) return normalizeWorkspacePayload(parsed);
      }
    }
    if (cf.kvNamespaceId) {
      const kvList = await cfKvGet<StoredBackupRecord[]>(cf, `backups:${userId}`);
      const kvFound = Array.isArray(kvList) ? kvList.find((b) => b.id === safeBackupId) : null;
      if (kvFound?.payload) return normalizeWorkspacePayload(kvFound.payload);
    }
  }

  const found = readLocalBackups(userId).find((b) => b.id === safeBackupId);
  return found ? normalizeWorkspacePayload(found.payload) : null;
}

async function deleteUserBackup(userId: string, backupId: string): Promise<void> {
  const safeBackupId = backupId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeBackupId) return;

  const localExisting = readLocalBackups(userId);
  writeLocalBackups(
    userId,
    localExisting.filter((b) => b.id !== safeBackupId)
  );

  const cf = getCloudflareConfig();
  if (cf) {
    if (cf.workerUrl && cf.workerToken) {
      await callCloudflareWorker(cf, '/backups/delete', { userId, backupId: safeBackupId });
    }
    if (cf.d1DatabaseId) {
      await queryCloudflareD1(cf, 'DELETE FROM errorex_backups WHERE id = ? AND user_id = ?', [safeBackupId, userId]);
    }
    if (cf.kvNamespaceId) {
      const kvList = await cfKvGet<StoredBackupRecord[]>(cf, `backups:${userId}`);
      if (Array.isArray(kvList)) {
        await cfKvPut(
          cf,
          `backups:${userId}`,
          kvList.filter((b) => b.id !== safeBackupId)
        );
      }
    }
  }
}

async function deleteUserAccountPermanently(userId: string): Promise<void> {
  const accounts = readLocalAccountsStore();
  const deletedAccount = accounts.find((acc) => acc.id === userId);
  const remaining = accounts.filter((acc) => acc.id !== userId);
  if (remaining.length !== accounts.length) {
    if (remaining.length === 0 && fs.existsSync(ACCOUNTS_FILE)) {
      fs.rmSync(ACCOUNTS_FILE, { force: true });
    } else {
      writeLocalAccountsStore(remaining);
    }
  }

  const wsFile = resolveUserScopedFile(WORKSPACES_DIR, userId);
  if (wsFile && fs.existsSync(wsFile)) {
    fs.rmSync(wsFile, { force: true });
  }
  const bkpFile = resolveUserScopedFile(BACKUPS_DIR, userId);
  if (bkpFile && fs.existsSync(bkpFile)) {
    fs.rmSync(bkpFile, { force: true });
  }

  const cf = getCloudflareConfig();
  if (cf) {
    try {
      if (cf.workerUrl && cf.workerToken) {
        await callCloudflareWorker(cf, '/accounts/delete', { userId });
      }
      if (cf.d1DatabaseId) {
        await queryCloudflareD1(cf, 'DELETE FROM errorex_backups WHERE user_id = ?', [userId]);
        await queryCloudflareD1(cf, 'DELETE FROM errorex_workspaces WHERE user_id = ?', [userId]);
        await queryCloudflareD1(cf, 'DELETE FROM errorex_profiles WHERE user_id = ?', [userId]);
        await queryCloudflareD1(cf, 'DELETE FROM errorex_accounts WHERE id = ?', [userId]);
      }
      if (cf.kvNamespaceId) {
        if (deletedAccount?.email) {
          await cfKvDelete(cf, `account:email:${deletedAccount.email}`);
        }
        await cfKvDelete(cf, `account:id:${userId}`);
        await cfKvDelete(cf, `profile:${userId}`);
        await cfKvDelete(cf, `workspace:${userId}`);
        await cfKvDelete(cf, `backups:${userId}`);
      }
    } catch (err) {
      console.warn('[Cloudflare] permanent account deletion notice:', err);
    }
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = crypto.scryptSync(password, salt, 64);
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

function createSessionToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return null;
  try {
    const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!decoded?.uid || typeof decoded.exp !== 'number') return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded.uid;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isRequestHttps(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const cfVisitor = String(req.headers['cf-visitor'] || '').toLowerCase();
  return req.secure || xfProto.includes('https') || cfVisitor.includes('https');
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const attrs = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isRequestHttps(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const attrs = [`${AUTH_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isRequestHttps(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function verifyCsrfAndOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = String(req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (originHost === forwardedHost || originHost === host) return true;
    return req.headers['x-requested-with'] === 'XMLHttpRequest';
  } catch {
    return false;
  }
}

async function getAuthenticatedUser(req: Pick<http.IncomingMessage, 'headers'>): Promise<PublicAccount | null> {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[AUTH_COOKIE_NAME];
  if (!token) return null;
  const uid = verifySessionToken(token);
  if (!uid) return null;
  const account = await findAccountById(uid);
  if (!account) return null;
  return { id: account.id, name: account.name, email: account.email };
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!verifyCsrfAndOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin.' });
    return;
  }
  void getAuthenticatedUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: 'Please create an account or sign in first.' });
        return;
      }
      (req as Request & { authUser?: PublicAccount }).authUser = user;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: 'Please create an account or sign in first.' });
    });
}

function isValidGmail(email: string): boolean {
  return email.length <= 160 && /^[a-z0-9._%+-]+@gmail\.com$/i.test(email);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    const cf = getCloudflareConfig();
    const backend = cf
      ? cf.workerUrl
        ? 'cloudflare-worker'
        : cf.d1DatabaseId
        ? 'cloudflare-d1'
        : 'cloudflare-kv'
      : 'cloudflare-ready-local';

    let d1Connected = false;
    let d1Error: string | null = null;
    if (cf?.d1DatabaseId) {
      const probe = await rawQueryCloudflareD1<{ ok?: number }>(cf, 'SELECT 1 AS ok', [], 6_000).catch((e) => ({
        ok: false,
        results: [],
        error: e instanceof Error ? e.message : String(e),
      }));
      d1Connected = probe.ok;
      if (!probe.ok) {
        d1Error = probe.error || 'D1 probe failed';
      }
    }

    let workerConnected = false;
    if (cf?.workerUrl && cf.workerToken) {
      try {
        const wRes = await fetch(`${cf.workerUrl}/health`, { signal: AbortSignal.timeout(5_000) });
        workerConnected = wRes.ok;
      } catch {
        workerConnected = false;
      }
    }

    let kvConnected = false;
    let kvError: string | null = null;
    if (cf?.accountId && cf.apiToken && cf.kvNamespaceId) {
      try {
        const kvUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/storage/kv/namespaces/${encodeURIComponent(cf.kvNamespaceId)}/keys?limit=10`;
        const kvRes = await fetch(kvUrl, {
          headers: { Authorization: `Bearer ${cf.apiToken}` },
          signal: AbortSignal.timeout(5_000),
        });
        kvConnected = kvRes.ok;
        if (!kvRes.ok) {
          const kvJson = (await kvRes.json().catch(() => null)) as { errors?: Array<{ message?: string }> } | null;
          kvError = kvJson?.errors?.[0]?.message || `HTTP ${kvRes.status}`;
        }
      } catch (e) {
        kvConnected = false;
        kvError = e instanceof Error ? e.message : String(e);
      }
    }

    res.json({
      status: 'ok',
      service: 'ERROREX AI',
      backend,
      bindings: {
        workerConfigured: Boolean(cf?.workerUrl && cf?.workerToken),
        workerConnected,
        d1Configured: Boolean(cf?.accountId && cf?.apiToken && cf?.d1DatabaseId),
        d1Connected,
        ...(d1Error ? { d1Error } : {}),
        kvConfigured: Boolean(cf?.accountId && cf?.apiToken && cf?.kvNamespaceId),
        kvConnected,
        ...(kvError ? { kvError } : {}),
        r2Configured: false,
        sessionSecretEnvConfigured: Boolean((process.env.SESSION_SECRET || '').trim() && !(process.env.SESSION_SECRET || '').includes('MY_SESSION_SECRET')),
        geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      },
    });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    void syncAllLocalDataToCloudflareOnce();
    const user = await getAuthenticatedUser(req);
    if (!user) {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[AUTH_COOKIE_NAME]) {
        clearSessionCookie(req, res);
      }
      res.json({ authenticated: false, user: null });
      return;
    }
    void syncProfileToCloudflare(user);
    res.json({ authenticated: true, user });
  });

  app.post('/api/auth/signup', rateLimiter, async (req: Request, res: Response) => {
    if (!verifyCsrfAndOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!isValidGmail(email)) {
      res.status(400).json({ error: 'Please enter a valid Gmail address (e.g. yourname@gmail.com).' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    const existing = await findAccountByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'A Gmail account with this address already exists. Please sign in.' });
      return;
    }

    const newAccount: StoredAccount = {
      id: `user-${crypto.randomUUID()}`,
      name,
      email,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };

    const result = await createStoredAccount(newAccount);
    if (result === 'conflict') {
      res.status(409).json({ error: 'A Gmail account with this address already exists. Please sign in.' });
      return;
    }

    await syncProfileToCloudflare(newAccount);
    const cf = getCloudflareConfig();
    if (cf) {
      void saveWorkspaceToCloudflare(
        cf,
        newAccount.id,
        normalizeWorkspacePayload({ updatedAt: newAccount.createdAt })
      );
    }
    void syncAllLocalDataToCloudflareOnce();

    const token = createSessionToken(newAccount.id);
    setSessionCookie(req, res, token);

    res.status(201).json({
      user: {
        id: newAccount.id,
        name: newAccount.name,
        email: newAccount.email,
      },
    });
  });

  app.post('/api/auth/login', rateLimiter, async (req: Request, res: Response) => {
    if (!verifyCsrfAndOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidGmail(email) || !password) {
      res.status(400).json({ error: 'Please enter a valid Gmail address (yourname@gmail.com) and password.' });
      return;
    }

    const existing = await findAccountByEmail(email);
    if (!existing) {
      crypto.scryptSync(password, DUMMY_PASSWORD_SALT, 64);
      res.status(401).json({ error: 'Invalid Gmail address or password.' });
      return;
    }

    if (!verifyPassword(password, existing.passwordHash)) {
      res.status(401).json({ error: 'Invalid Gmail address or password.' });
      return;
    }

    await syncProfileToCloudflare(existing);
    void syncAllLocalDataToCloudflareOnce();

    const token = createSessionToken(existing.id);
    setSessionCookie(req, res, token);

    res.json({
      user: {
        id: existing.id,
        name: existing.name,
        email: existing.email,
      },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!verifyCsrfAndOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.delete('/api/auth/account', requireAuth, rateLimiter, async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      await deleteUserAccountPermanently(authUser.id);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not remove account right now.' });
    }
  });

  app.use('/api/workspace', requireAuth);
  app.use('/api/backups', requireAuth);
  app.use('/api/media', requireAuth);
  app.use('/api/ai', requireAuth);

  app.get('/api/workspace', async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      const workspace = await getUserWorkspace(authUser.id);
      res.json({ workspace });
    } catch {
      res.status(500).json({ error: 'Could not load workspace right now.' });
    }
  });

  app.put('/api/workspace', async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      const saved = await saveUserWorkspace(authUser.id, req.body);
      res.json({ workspace: saved });
    } catch {
      res.status(500).json({ error: 'Could not save workspace right now.' });
    }
  });

  app.get('/api/backups', async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      const backups = await listUserBackups(authUser.id);
      res.json({ backups });
    } catch {
      res.status(500).json({ error: 'Could not load backups right now.' });
    }
  });

  app.post('/api/backups', rateLimiter, async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      const label = sanitizeText(req.body?.label, 90);
      const rawWorkspace = req.body?.workspace;
      const baseWorkspace =
        rawWorkspace && typeof rawWorkspace === 'object'
          ? normalizeWorkspacePayload(rawWorkspace)
          : (await getUserWorkspace(authUser.id)) || normalizeWorkspacePayload({});
      const backup = await createUserBackup(authUser.id, label, baseWorkspace);
      res.status(201).json({ backup });
    } catch {
      res.status(500).json({ error: 'Could not create backup right now.' });
    }
  });

  app.post('/api/backups/:id/restore', rateLimiter, async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      const backupId = sanitizeText(req.params?.id, 100);
      const payload = await getUserBackupPayload(authUser.id, backupId);
      if (!payload) {
        res.status(404).json({ error: 'Backup snapshot not found.' });
        return;
      }
      const restored = await saveUserWorkspace(authUser.id, payload);
      res.json({ workspace: restored });
    } catch {
      res.status(500).json({ error: 'Could not restore backup right now.' });
    }
  });

  app.delete('/api/backups/:id', async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: PublicAccount }).authUser;
      if (!authUser) {
        res.status(401).json({ error: 'Please sign in first.' });
        return;
      }
      const backupId = sanitizeText(req.params?.id, 100);
      await deleteUserBackup(authUser.id, backupId);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete backup right now.' });
    }
  });

  app.post('/api/media/find-song', rateLimiter, async (req: Request, res: Response) => {
    try {
      const query = sanitizeText(req.body?.query, 180);
      const rawKind = sanitizeText(req.body?.kind, 20).toLowerCase();
      const kind: SongKind =
        rawKind === 'naat' || rawKind === 'ghazal' || rawKind === 'poetry' ? rawKind : 'song';
      if (!query) {
        res.status(400).json({ found: false, error: 'Please provide a song, naat, or ghazal name.' });
        return;
      }
      const track = await resolveSongTrack(query, kind);
      if (!track) {
        res.json({ found: false });
        return;
      }
      res.json({ found: true, track });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/media/find-book', rateLimiter, async (req: Request, res: Response) => {
    try {
      const rawQuery = sanitizeText(req.body?.query, 240);
      if (!rawQuery) {
        res.status(400).json({ found: false, error: 'Please provide a book name or topic.' });
        return;
      }
      const resolved = await resolveTopicPhotosAndMeta(rawQuery);
      res.json({ found: resolved.photos.length > 0, query: resolved.subject || rawQuery, photos: resolved.photos });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/ai/chat/stream', rateLimiter, async (req: Request, res: Response) => {
    try {
      const rawPrompt = sanitizeText(req.body?.prompt, 6000);
      if (!rawPrompt) {
        res.status(400).json({ error: "Tell ERROREX what you'd like to ask or chat about first." });
        return;
      }
      const isTransform = Boolean(sanitizeText(req.body?.transformAction, 40));
      const wantsPhoto = !isTransform && wantsBookPhoto(rawPrompt);
      const needsBookGrounding = !isTransform && wantsBookOrIslamicGrounding(rawPrompt);
      const [grounded, photoLookup] = await Promise.all([
        needsBookGrounding ? lookupBookOrIslamicKnowledge(rawPrompt) : Promise.resolve(null),
        wantsPhoto ? resolveTopicPhotosAndMeta(rawPrompt, req.body?.history) : Promise.resolve(null),
      ]);

      let bookPhotos: BookPhotoItem[] = photoLookup?.photos || [];
      if (wantsPhoto && bookPhotos.length === 0 && grounded?.suggestedBookTitle) {
        const retryBook = await resolveTopicPhotosAndMeta(rawPrompt, req.body?.history, grounded.suggestedBookTitle);
        bookPhotos = retryBook.photos;
      }

      const referenceBlock = [
        grounded?.found ? grounded.reference : '',
        photoLookup?.summary ? `[VERIFIED FACTUAL OVERVIEW FOR "${photoLookup.subject}"]\n${photoLookup.summary}` : '',
        bookPhotos.length > 0
          ? `Internal context (do NOT copy or echo this note verbatim): Real reference photo(s) are already attached below this message (${bookPhotos.map((p) => `${p.title} (${p.source})`).join(', ')}). Confirm warmly in natural words that the real photo(s) are shown below alongside complete, structured details (what it is, history/background, how it works/is used, benefits/effects, and legal/illegal or right/wrong verdict where applicable).`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const { systemInstruction, contents } = buildChatPayload(req.body || {}, referenceBlock);

      const ai = getAiClient();
      const { iterator, first } = await generateStreamWithSmartFallback(ai, { contents, systemInstruction });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let fullText = '';
      let step = first;
      while (!step.done && !res.writableEnded) {
        const piece = step.value?.text || '';
        if (piece) {
          fullText += piece;
          res.write(`data: ${JSON.stringify({ chunk: piece })}\n\n`);
        }
        step = await withTimeout(iterator.next(), 25_000, 'chat-stream-chunk');
      }
      if (res.writableEnded) return;

      if (!fullText.trim()) {
        res.write(`data: ${JSON.stringify({ error: 'ERROREX could not craft a response. Please try again.' })}\n\n`);
        res.end();
        return;
      }

      if (bookPhotos.length > 0 && !fullText.includes('![')) {
        const photoMd = formatBookPhotosMarkdown(bookPhotos);
        fullText += photoMd;
        res.write(`data: ${JSON.stringify({ bookPhotos, chunk: photoMd })}\n\n`);
      }

      res.write(`data: ${JSON.stringify({ done: true, fullText, ...(bookPhotos.length > 0 ? { bookPhotos } : {}) })}\n\n`);
      res.end();
    } catch (err) {
      if (!res.headersSent) {
        handleAiError(res, err);
      } else {
        const mapped = getUserFriendlyAiErrorMessage(err);
        res.write(`data: ${JSON.stringify({ error: mapped.error })}\n\n`);
        res.end();
      }
    }
  });

  app.post('/api/ai/chat', rateLimiter, async (req: Request, res: Response) => {
    try {
      const isTransform = Boolean(sanitizeText(req.body?.transformAction, 40));
      const rawPrompt = sanitizeText(req.body?.prompt, isTransform ? 35000 : 6000);
      if (!rawPrompt) {
        res.status(400).json({ error: "Tell ERROREX what you'd like to ask or chat about first." });
        return;
      }
      const wantsPhoto = !isTransform && wantsBookPhoto(rawPrompt);
      const needsBookGrounding = !isTransform && wantsBookOrIslamicGrounding(rawPrompt);
      const [grounded, photoLookup] = await Promise.all([
        needsBookGrounding ? lookupBookOrIslamicKnowledge(rawPrompt) : Promise.resolve(null),
        wantsPhoto ? resolveTopicPhotosAndMeta(rawPrompt, req.body?.history) : Promise.resolve(null),
      ]);

      let bookPhotos: BookPhotoItem[] = photoLookup?.photos || [];
      if (wantsPhoto && bookPhotos.length === 0 && grounded?.suggestedBookTitle) {
        const retryBook = await resolveTopicPhotosAndMeta(rawPrompt, req.body?.history, grounded.suggestedBookTitle);
        bookPhotos = retryBook.photos;
      }

      const referenceBlock = [
        grounded?.found ? grounded.reference : '',
        photoLookup?.summary ? `[VERIFIED FACTUAL OVERVIEW FOR "${photoLookup.subject}"]\n${photoLookup.summary}` : '',
        bookPhotos.length > 0
          ? `Internal context (do NOT copy or echo this note verbatim): Real reference photo(s) are already attached below this message (${bookPhotos.map((p) => `${p.title} (${p.source})`).join(', ')}). Confirm warmly in natural words that the real photo(s) are shown below alongside complete, structured details.`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const { prompt, systemInstruction, contents } = buildChatPayload(req.body || {}, referenceBlock);

      const ai = getAiClient();
      const isLongTransform = prompt.length > 2000;
      const response = await generateWithSmartFallback(ai, {
        contents,
        systemInstruction,
        primaryTimeoutMs: isLongTransform ? 55_000 : undefined,
        fallbackTimeoutMs: isLongTransform ? 65_000 : undefined,
        retryBudgetMs: isLongTransform ? 90_000 : undefined,
      });

      let text = response.text?.trim();
      if (!text) {
        res.status(502).json({ error: 'ERROREX could not craft a response. Please try again.' });
        return;
      }

      if (!wantsPhoto) {
        text = text.replace(/!\[[^\]]*\]\([^)]+\)\n*/g, '').trim();
      } else if (bookPhotos.length > 0 && !text.includes('![')) {
        text += formatBookPhotosMarkdown(bookPhotos);
      }

      res.json({ text, ...(wantsPhoto && bookPhotos.length > 0 ? { bookPhotos } : {}) });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/ai/voice-turn', rateLimiter, async (req: Request, res: Response) => {
    try {
      let userTranscript = sanitizeText(req.body?.transcript, 4000);
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawMime = sanitizeText(req.body?.audioMimeType, 80) || 'audio/webm';
      const audioMimeType = rawMime.split(';')[0].trim() || 'audio/webm';
      const voiceLanguage = sanitizeText(req.body?.language, 40) || 'Auto';
      const emotion = sanitizeText(req.body?.emotion, 24).toLowerCase() || 'auto';
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const voicePersona = normalizeVoicePersona(req.body?.voicePersona);
      const requestedVoice = sanitizeText(req.body?.voiceName, 30);
      const personaCfg = getVoicePersonaConfig(voicePersona, requestedVoice, emotion);

      const ai = getAiClient();

      if (!userTranscript && audioBase64) {
        const audioPart = {
          inlineData: {
            mimeType: audioMimeType,
            data: audioBase64,
          },
        };
        const transcribePrompt =
          voiceLanguage && voiceLanguage !== 'Auto'
            ? `Transcribe the user's spoken words accurately (${voiceLanguage} / Urdu / Hindi / English if spoken). Return ONLY the exact spoken transcript, or empty string if there is only silence or background noise.`
            : 'Transcribe the user speech accurately in the exact language spoken (English, Urdu, Roman Urdu, Hindi, or Punjabi). Return ONLY the spoken transcript, or empty string if only silence/noise.';

        try {
          const sttRes = await withRetry(
            () =>
              withTimeout(
                ai.models.generateContent({
                  model: 'gemini-3.5-transcribe',
                  contents: { parts: [audioPart, { text: transcribePrompt }] },
                }),
                18_000,
                'gemini-3.5-transcribe'
              ),
            { maxAttempts: 2, baseDelayMs: 600, retryBudgetMs: 22_000 }
          );
          userTranscript = sanitizeText(sttRes.text, 4000);
        } catch (sttErr) {
          if (isAuthError(sttErr)) throw sttErr;
          const fallbackStt = await generateWithSmartFallback(ai, {
            contents: { parts: [audioPart, { text: transcribePrompt }] },
            systemInstruction:
              'You are a speech transcriber. Output ONLY the exact spoken words from the audio with no commentary. If silent or unintelligible noise, output nothing.',
            primaryTimeoutMs: 16_000,
            fallbackTimeoutMs: 18_000,
            retryBudgetMs: 22_000,
          });
          userTranscript = sanitizeText(fallbackStt.text, 4000);
        }
      }

      if (!userTranscript) {
        res.json({
          inaudible: true,
          userTranscript: '',
          replyText: '',
          cleanSpeechText: '',
        });
        return;
      }

      const history: ChatHistoryItem[] = rawHistory
        .slice(-10)
        .filter(
          (item: unknown): item is ChatHistoryItem =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatHistoryItem).role === 'user' || (item as ChatHistoryItem).role === 'assistant') &&
            typeof (item as ChatHistoryItem).content === 'string'
        );

      const wantsNovelContext = /\b(novel|noval|story|kahani|kissa|afsaana|peer[- ]e[- ]kamil|jannat ke pattay|namal|aab[- ]e[- ]hayat|yaram|alif|raja gidh|amar bail|humsafar)\b/i.test(
        userTranscript
      );
      const wantsBookRef = !wantsNovelContext && wantsBookOrIslamicGrounding(userTranscript);
      const [novelLookup, bookLookup] = await Promise.all([
        wantsNovelContext ? lookupNovelStoryPlot(userTranscript) : Promise.resolve(null),
        wantsBookRef ? lookupBookOrIslamicKnowledge(userTranscript) : Promise.resolve(null),
      ]);

      const voiceSystemInstruction = [
        'You are ERROREX speaking live on a voice call. Talk calmly, clearly, and 100% like a real normal human friend — NOT a robot, NOT an assistant, NOT rushed.',
        CREATOR_IDENTITY_RULE,
        personaCfg.promptPersonaRule,
        getVoiceLanguageRule(voiceLanguage),
        getEmotionInstruction(emotion),
        VOICE_PERFORMANCE_RULE,
        BOOK_AND_SPIRITUAL_KNOWLEDGE_RULE,
        LEGAL_AND_ILLEGAL_GUIDANCE_RULE,
        novelLookup?.found
          ? `VERIFIED NOVEL PLOT REFERENCE (Use this to tell the COMPLETE story from beginning to ending cleanly):\n${novelLookup.outline}`
          : '',
        bookLookup?.found
          ? `VERIFIED BOOK & SCHOLARLY REFERENCE (Use this accurately with clear right-vs-wrong & non-harm guidance):\n${bookLookup.reference}`
          : '',
        [
          'REAL HUMAN VOICE CONVERSATION RULES:',
          '- Listen closely to what the user said, understand the full context and emotion, and respond calmly and clearly so the user immediately understands you.',
          '- Use natural spoken rhythm, simple everyday words, and genuine human warmth.',
          '- For normal conversation, answer in 1 to 2 clear, calm spoken sentences; when singing or reciting a song, naat, ghazal, or poetry, perform the complete multi-stanza piece with full emotion; when asked for a novel story, book explanation, Islamic guidance, or Ruqyah/Hifazat Duas, give a thorough, helpful, complete spoken answer (and refuse any request to harm/kill anyone while offering safe Sunnah protection Duas instead).',
          '- Plain spoken text only — zero markdown, zero bullet lists, zero robotic phrases.',
          '- NEVER say you are virtual, digital, a program, a bot, or an AI. Answer everyday personal questions warmly like a real human friend.',
        ].join('\n'),
      ]
        .filter(Boolean)
        .join('\n\n');

      const contents = [
        ...history.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 3000) }],
        })),
        {
          role: 'user',
          parts: [{ text: userTranscript }],
        },
      ];

      const aiRes = await generateWithSmartFallback(ai, {
        contents,
        systemInstruction: voiceSystemInstruction,
        primaryTimeoutMs: 18_000,
        fallbackTimeoutMs: 20_000,
        retryBudgetMs: 24_000,
        hedgedFastMode: true,
      });

      const replyText = aiRes.text?.trim() || '';
      if (!replyText) {
        res.status(502).json({ error: 'ERROREX could not craft a spoken reply right now. Please try again.' });
        return;
      }

      const cleanSpeechText = stripForSpeech(replyText) || replyText;
      res.json({
        inaudible: false,
        userTranscript,
        replyText,
        cleanSpeechText,
      });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/ai/voice-turn/stream', rateLimiter, async (req: Request, res: Response) => {
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const writeSse = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      let userTranscript = sanitizeText(req.body?.transcript, 4000);
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawMime = sanitizeText(req.body?.audioMimeType, 80) || 'audio/webm';
      const audioMimeType = rawMime.split(';')[0].trim() || 'audio/webm';
      const voiceLanguage = sanitizeText(req.body?.language, 40) || 'Auto';
      const emotion = sanitizeText(req.body?.emotion, 24).toLowerCase() || 'auto';
      const requestedVoice = sanitizeText(req.body?.voiceName, 30);
      const voicePersona = normalizeVoicePersona(req.body?.voicePersona);
      const personaCfg = getVoicePersonaConfig(voicePersona, requestedVoice, emotion);
      const voiceName = personaCfg.voiceName;
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

      const ai = getAiClient();

      if (!userTranscript && audioBase64) {
        const audioPart = {
          inlineData: {
            mimeType: audioMimeType,
            data: audioBase64,
          },
        };
        const transcribePrompt =
          voiceLanguage && voiceLanguage !== 'Auto'
            ? `Transcribe the user speech accurately (${voiceLanguage}). Return ONLY the exact spoken words, or empty if silent.`
            : 'Transcribe the user speech accurately (English, Urdu, Roman Urdu, Hindi, or Punjabi). Return ONLY the exact spoken words, or empty if silent.';

        try {
          const sttRes = await withTimeout(
            ai.models.generateContent({
              model: 'gemini-3.5-transcribe',
              contents: { parts: [audioPart, { text: transcribePrompt }] },
            }),
            9_000,
            'gemini-3.5-transcribe'
          );
          userTranscript = sanitizeText(sttRes.text, 4000);
        } catch (sttErr) {
          if (isAuthError(sttErr)) throw sttErr;
          const fallbackStt = await generateWithSmartFallback(ai, {
            contents: { parts: [audioPart, { text: transcribePrompt }] },
            systemInstruction:
              'Output ONLY the exact spoken words from the audio with zero extra commentary. If silent, output nothing.',
            primaryTimeoutMs: 15_000,
            fallbackTimeoutMs: 16_000,
            retryBudgetMs: 18_000,
            hedgedFastMode: true,
          });
          userTranscript = sanitizeText(fallbackStt.text, 4000);
        }
      }

      if (!userTranscript) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        writeSse({ inaudible: true, done: true, userTranscript: '', replyText: '', cleanSpeechText: '' });
        res.end();
        return;
      }

      const history: ChatHistoryItem[] = rawHistory
        .slice(-8)
        .filter(
          (item: unknown): item is ChatHistoryItem =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatHistoryItem).role === 'user' || (item as ChatHistoryItem).role === 'assistant') &&
            typeof (item as ChatHistoryItem).content === 'string'
        );

      const wantsNovelContext = /\b(novel|noval|story|kahani|kissa|afsaana|peer[- ]e[- ]kamil|jannat ke pattay|namal|aab[- ]e[- ]hayat|yaram|alif|raja gidh|amar bail|humsafar)\b/i.test(
        userTranscript
      );
      const wantsPhotoNow = wantsBookPhoto(userTranscript);
      const wantsBookRef = !wantsNovelContext && wantsBookOrIslamicGrounding(userTranscript);
      const [novelLookup, bookLookup, photoLookup] = await Promise.all([
        wantsNovelContext ? lookupNovelStoryPlot(userTranscript) : Promise.resolve(null),
        wantsBookRef ? lookupBookOrIslamicKnowledge(userTranscript) : Promise.resolve(null),
        wantsPhotoNow ? resolveTopicPhotosAndMeta(userTranscript, history) : Promise.resolve(null),
      ]);

      let bookPhotos: BookPhotoItem[] = photoLookup?.photos || [];
      if (wantsPhotoNow && bookPhotos.length === 0 && (bookLookup?.suggestedBookTitle || novelLookup?.title)) {
        const retryTopic = bookLookup?.suggestedBookTitle || novelLookup?.title || '';
        const retryRes = await resolveTopicPhotosAndMeta(userTranscript, history, retryTopic);
        bookPhotos = retryRes.photos;
      }

      const voiceSystemInstruction = [
        'You are ERROREX talking live on a voice call. Sound calm, relaxed, crystal-clear, and 100% like a normal real human friend — never rushed, never robotic.',
        CREATOR_IDENTITY_RULE,
        personaCfg.promptPersonaRule,
        getVoiceLanguageRule(voiceLanguage),
        getEmotionInstruction(emotion),
        VOICE_PERFORMANCE_RULE,
        BOOK_AND_SPIRITUAL_KNOWLEDGE_RULE,
        LEGAL_AND_ILLEGAL_GUIDANCE_RULE,
        PHOTO_WITH_DETAILS_RULE,
        novelLookup?.found
          ? `VERIFIED NOVEL PLOT REFERENCE (Use this to narrate the COMPLETE story from start to ending):\n${novelLookup.outline}`
          : '',
        bookLookup?.found
          ? `VERIFIED BOOK & SCHOLARLY REFERENCE (Use this accurately with clear right-vs-wrong, how it is practiced, what it does, & non-harm guidance):\n${bookLookup.reference}`
          : '',
        photoLookup?.summary
          ? `VERIFIED REFERENCE OVERVIEW FOR "${photoLookup.subject}":\n${photoLookup.summary}`
          : '',
        bookPhotos.length > 0
          ? `Internal context (do NOT copy or echo this note verbatim): Real reference photo(s) are shown on screen (${bookPhotos.map((p) => `${p.title} (${p.source})`).join(', ')}). Tell the user warmly in natural spoken words that the real photo(s) are displayed on screen and give complete, clear spoken details about it.`
          : '',
        'VOICE RULES: Understand the user exact words and mood deeply, then reply calmly in 1–2 short everyday spoken sentences for normal chat; perform the complete heartfelt multi-stanza piece whenever asked for a song, naat, ghazal, or poetry; narrate the COMPLETE detailed story from start to ending whenever asked for a novel or kahani; and explain topics/books with real photos on screen, complete details, legal/illegal or right/wrong verdicts, and safe protection Duas clearly while refusing any request to harm or kill anyone. Plain text only, zero markdown. NEVER say you are virtual, digital, a bot, or an AI.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const contents = [
        ...history.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 1200) }],
        })),
        {
          role: 'user',
          parts: [{ text: userTranscript }],
        },
      ];

      let streamPair: {
        iterator: AsyncIterator<{ text?: string }>;
        first: IteratorResult<{ text?: string }>;
      };

      try {
        streamPair = await generateStreamWithSmartFallback(ai, {
          contents,
          systemInstruction: voiceSystemInstruction,
          fastVoiceMode: true,
        });
      } catch (streamErr) {
        if (isAuthError(streamErr) || isQuotaOrRateError(streamErr)) throw streamErr;
        const unaryRes = await generateWithSmartFallback(ai, {
          contents,
          systemInstruction: voiceSystemInstruction,
          primaryTimeoutMs: 18_000,
          fallbackTimeoutMs: 18_000,
          retryBudgetMs: 20_000,
        });
        const unaryText = unaryRes.text || '';
        streamPair = {
          first: { done: false, value: { text: unaryText } },
          iterator: {
            async next() {
              return { done: true, value: undefined };
            },
          },
        };
      }

      const { iterator, first } = streamPair;

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let ttsFailed = isTtsCoolingDown();
      writeSse({
        transcript: userTranscript,
        ttsFallback: ttsFailed,
        ...(bookPhotos.length > 0 ? { bookPhotos } : {}),
      });

      const ttsAi = getTtsAiClient();
      const voiceStyle = personaCfg.style || getVoiceStylePrompt(emotion);
      let ttsQueue: Promise<void> = Promise.resolve();
      let anyTtsSent = false;

      const enqueueSentenceTts = (rawSentence: string) => {
        const cleanSentence = stripForSpeech(rawSentence);
        if (!cleanSentence || clientClosed || ttsFailed) return;

        ttsQueue = ttsQueue.then(async () => {
          if (clientClosed || ttsFailed) return;
          try {
            await withTimeout(
              (async () => {
                const ttsStream = await withTimeout(
                  ttsAi.models.generateContentStream({
                    model: 'gemini-3.8-flash-lite-tts',
                    contents: [
                      {
                        role: 'user',
                        parts: [
                          {
                            text: cleanSentence,
                            speechMetadata: { style: voiceStyle },
                          },
                        ],
                      },
                    ],
                    config: {
                      responseModalities: ['AUDIO'],
                      speechConfig: {
                        voiceConfig: {
                          prebuiltVoiceConfig: { voiceName },
                        },
                      },
                    },
                  }),
                  4_200,
                  'gemini-3.8-flash-lite-tts-open'
                );

                const ttsIter = ttsStream[Symbol.asyncIterator]();
                let isFirstChunk = true;
                while (!clientClosed) {
                  const nextStep = await withTimeout(
                    ttsIter.next(),
                    isFirstChunk ? 4_200 : 5_000,
                    'gemini-3.8-flash-lite-tts-chunk'
                  );
                  if (nextStep.done || clientClosed) break;
                  const b64 = nextStep.value?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
                  if (!b64) continue;
                  let buf = Buffer.from(b64, 'base64');
                  if (isFirstChunk && buf.length > 44 && buf.subarray(0, 4).toString('ascii') === 'RIFF') {
                    buf = buf.subarray(44);
                  }
                  isFirstChunk = false;
                  if (buf.length > 0) {
                    anyTtsSent = true;
                    writeSse({ audioPcm: buf.toString('base64') });
                  }
                }
              })(),
              9_000,
              'gemini-3.8-flash-lite-tts-stream'
            );
          } catch (ttsErr) {
            markTtsCooldownIfQuota(ttsErr);
            ttsFailed = true;
            writeSse({ ttsFallback: true });
          }
        });
      };

      let fullText = '';
      let sentenceBuffer = '';
      let step = first;

      while (!step.done && !clientClosed && !res.writableEnded) {
        const piece = step.value?.text || '';
        if (piece) {
          fullText += piece;
          sentenceBuffer += piece;
          writeSse({ textChunk: piece });

          const boundaryMatch = sentenceBuffer.match(/^([\s\S]{10,}?[.!?۔\n])([\s\S]*)$/);
          if (boundaryMatch) {
            const completeSentence = boundaryMatch[1].trim();
            sentenceBuffer = boundaryMatch[2] || '';
            if (completeSentence) {
              enqueueSentenceTts(completeSentence);
            }
          }
        }
        step = await withTimeout(iterator.next(), 25_000, 'voice-stream-chunk');
      }

      if (sentenceBuffer.trim()) {
        enqueueSentenceTts(sentenceBuffer.trim());
      }

      await ttsQueue;
      if (clientClosed || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
      }

      const trimmedReply = fullText.trim();
      if (!trimmedReply) {
        writeSse({ error: 'ERROREX could not craft a spoken reply right now. Please try again.' });
        res.end();
        return;
      }

      const cleanSpeechText = stripForSpeech(trimmedReply) || trimmedReply;
      writeSse({
        done: true,
        inaudible: false,
        userTranscript,
        replyText: trimmedReply,
        cleanSpeechText,
        ttsFallback: !anyTtsSent,
        ...(bookPhotos.length > 0 ? { bookPhotos } : {}),
      });
      res.end();
    } catch (err) {
      if (!res.headersSent) {
        handleAiError(res, err);
      } else {
        const mapped = getUserFriendlyAiErrorMessage(err);
        writeSse({ error: mapped.error });
        if (!res.writableEnded) res.end();
      }
    }
  });

  app.post('/api/ai/tts', rateLimiter, async (req: Request, res: Response) => {
    try {
      const rawText = sanitizeText(req.body?.text, 2000);
      const speechText = stripForSpeech(rawText);
      const requestedVoice = sanitizeText(req.body?.voiceName, 30);
      const voicePersona = normalizeVoicePersona(req.body?.voicePersona);
      const emotion = sanitizeText(req.body?.emotion, 24).toLowerCase() || 'auto';
      const personaCfg = getVoicePersonaConfig(voicePersona, requestedVoice, emotion);
      const voiceName = personaCfg.voiceName;

      if (!speechText) {
        res.status(400).json({ error: 'Nothing to speak.' });
        return;
      }

      const ttsAi = getTtsAiClient();
      const response = await withRetry(
        () =>
          withTimeout(
            ttsAi.models.generateContent({
              model: 'gemini-3.8-flash-lite-tts',
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: speechText,
                      speechMetadata: {
                        style: personaCfg.style || getVoiceStylePrompt(emotion),
                      },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            }),
            16_000,
            'gemini-3.8-flash-lite-tts'
          ),
        { maxAttempts: 2, baseDelayMs: 600, retryBudgetMs: 20_000 }
      );

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const rawAudio = inlineData?.data;
      if (!rawAudio) {
        res.status(502).json({ error: 'Voice audio was empty.' });
        return;
      }

      const wavBase64 = wrapPcmAsWavIfNeeded(rawAudio);
      res.json({ audioBase64: wavBase64, mimeType: 'audio/wav' });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post('/api/ai/studio', rateLimiter, async (req: Request, res: Response) => {
    try {
      const studio = sanitizeText(req.body?.studio, 40);
      const params = (req.body?.params && typeof req.body.params === 'object' ? req.body.params : {}) as Record<
        string,
        unknown
      >;

      if (!studio) {
        res.status(400).json({ error: 'Invalid creative studio request.' });
        return;
      }

      const ai = getAiClient();

      if (studio === 'social') {
        const idea = sanitizeText(params.idea, 2000);
        const platforms = Array.isArray(params.platforms)
          ? params.platforms.map((p) => sanitizeText(p, 30)).filter(Boolean)
          : ['Instagram'];
        const selected = platforms.length > 0 ? platforms : ['Instagram'];
        const tone = sanitizeText(params.tone, 40) || 'Creative';
        const language = sanitizeText(params.language, 40) || 'English';

        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: [
            `Create EXACTLY 6 distinct, high-converting social media posts for this idea: "${idea}".`,
            `CRITICAL RULE: Generate ONLY for these user-selected platform(s): ${selected.join(', ')}. Do NOT generate posts for any other platform that is not in that list.`,
            selected.length === 1
              ? `Since only ${selected[0]} is selected, all 6 posts MUST have platform="${selected[0]}", each with a unique creative angle (e.g., Story Hook, Carousel/Short Punchy, Emotional/Relatable, Value/Tip, Engagement Question, Call-to-Action).`
              : `Distribute all 6 posts strictly across ONLY these selected platforms: ${selected.join(', ')}.`,
            `Language: ${language}. Tone: ${tone}.`,
          ].join('\n'),
          systemInstruction:
            'You are ERROREX AI Social Media Studio. Always return exactly 6 posts in JSON strictly matching ONLY the selected platform(s).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              posts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    platform: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    content: { type: Type.STRING },
                    hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['platform', 'headline', 'content', 'hashtags'],
                },
              },
            },
            required: ['posts'],
          },
        });

        const parsed = safeJsonParse<{
          posts?: Array<{ platform: string; headline: string; content: string; hashtags: string[] }>;
        }>(response.text, { posts: [] });
        const allowedSet = new Set(selected.map((s) => s.toLowerCase()));
        const filtered = (parsed.posts || []).map((p, idx) => ({
          ...p,
          platform: allowedSet.has((p.platform || '').toLowerCase()) ? p.platform : selected[idx % selected.length],
        }));
        if (filtered.length === 0) {
          res.status(502).json({ error: 'ERROREX could not generate posts right now. Please try again.' });
          return;
        }
        res.json({ structured: { posts: filtered.slice(0, 6) } });
        return;
      }

      const getScriptInstruction = (lang: string): string => {
        switch (lang) {
          case 'English':
            return 'STRICT SCRIPT RULE: Write 100% in standard English using ONLY the English (Latin) alphabet. Do NOT include Urdu, Hindi, or Romanized words.';
          case 'Pakistani Punjabi':
            return 'STRICT SCRIPT RULE: Write 100% in Pakistani Punjabi using ONLY the Urdu/Shahmukhi alphabet (اردو رسم الخط / شاہ مکھی). Do NOT write in Roman/English letters or Gurmukhi.';
          case 'Urdu':
            return 'STRICT SCRIPT RULE: Write 100% in Urdu using ONLY the Urdu alphabet (اردو رسم الخط). Do NOT use Roman Urdu or English letters.';
          case 'Saraiki':
            return 'STRICT SCRIPT RULE: Write 100% in Saraiki using ONLY the Saraiki/Urdu Arabic alphabet (سرائیکی رسم الخط). Do NOT use Roman letters.';
          case 'Roman Urdu':
            return 'STRICT SCRIPT RULE: Write in Roman Urdu using ONLY the English/Latin alphabet (Roman script).';
          case 'Hindi':
            return 'STRICT SCRIPT RULE: Write in Hindi using Devanagari script (हिन्दी).';
          case 'Pashto':
            return 'STRICT SCRIPT RULE: Write in Pashto using Pashto Arabic script (پښتو).';
          case 'Sindhi':
            return 'STRICT SCRIPT RULE: Write in Sindhi using Sindhi Arabic script (سنڌي).';
          case 'Arabic':
            return 'STRICT SCRIPT RULE: Write in Arabic using Arabic script (العربية).';
          case 'Persian':
            return 'STRICT SCRIPT RULE: Write in Persian/Farsi using Persian script (فارسی).';
          default:
            return '';
        }
      };

      const splitMisrasOnLine = (rawLine: string): string[] => {
        const trimmed = rawLine.trim();
        if (!trimmed) return [];
        if (/^#{1,4}\s+/.test(trimmed) || /^https?:\/\//i.test(trimmed)) {
          return [trimmed];
        }
        return trimmed
          .split(/\s+(?:\/\/|\/|\|)\s+/)
          .map((part) => part.trim())
          .filter(Boolean);
      };

      const formatLyricalLines = (raw: string): string => {
        const normalized = raw.replace(/\r\n/g, '\n').trim();
        const outLines: string[] = [];
        for (const rawLine of normalized.split('\n')) {
          const line = rawLine.trim();
          if (!line) {
            if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
              outLines.push('');
            }
            continue;
          }
          const parts = splitMisrasOnLine(line);
          for (const p of parts) {
            outLines.push(p);
          }
        }
        return outLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      };

      if (studio === 'poetry') {
        const theme = sanitizeText(params.theme, 2000);
        const language = sanitizeText(params.language, 40) || 'Urdu';
        const mood = sanitizeText(params.mood, 40) || 'Romantic';
        const length = sanitizeText(params.length, 30) || '4 Lines';
        if (!theme) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: [
            `Compose EXACTLY 4 completely distinct, original ${mood} poems in ${language}.`,
            `Each poem should be around ${length} long.`,
            `Theme / Inspiration: ${theme}`,
            `Make each of the 4 poems noticeably unique in imagery, opening line, and rhythm so the user can choose their favorite.`,
            `STRICT LINE-BY-LINE FORMATTING: Put EACH single line/misra as its OWN separate string inside stanzas[i].lines (Line 1 as index 0, Line 2 directly underneath as index 1, Line 3 as index 2, Line 4 as index 3). NEVER join two lines together in one string or separate them with '/', '|', or numbers.`,
            getScriptInstruction(language),
          ].join('\n'),
          systemInstruction:
            'You are ERROREX AI Poet Laureate. Return JSON containing exactly 4 original, deeply lyrical poems with distinct titles, short style labels, and stanzas where every single line of verse is its own separate string in the lines array. Follow the STRICT SCRIPT RULE accurately.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              poems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    style: { type: Type.STRING },
                    stanzas: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          lines: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                          },
                        },
                        required: ['lines'],
                      },
                    },
                  },
                  required: ['title', 'style', 'stanzas'],
                },
              },
            },
            required: ['poems'],
          },
        });

        const parsed = safeJsonParse<{
          poems?: Array<{
            title: string;
            style: string;
            stanzas?: Array<{ lines?: string[] }>;
            content?: string;
          }>;
        }>(response.text, { poems: [] });
        const poems = (parsed.poems || [])
          .slice(0, 4)
          .map((p) => {
            const contentFromStanzas = (p.stanzas || [])
              .map((st) =>
                (st.lines || [])
                  .flatMap((l) => splitMisrasOnLine(l))
                  .join('\n')
              )
              .filter(Boolean)
              .join('\n\n');
            return {
              title: p.title || 'Untitled',
              style: p.style || mood,
              content: contentFromStanzas || formatLyricalLines(p.content || ''),
            };
          })
          .filter((p) => p.content.trim().length > 0);
        if (poems.length === 0) {
          res.status(502).json({ error: 'ERROREX could not compose poems right now. Please try again.' });
          return;
        }
        res.json({ structured: { poems } });
        return;
      }

      if (studio === 'ghazal') {
        const theme = sanitizeText(params.theme, 2000);
        const language = sanitizeText(params.language, 40) || 'Urdu';
        const mood = sanitizeText(params.mood, 40) || 'Romantic';
        const ashaar = Math.min(11, Math.max(3, Number(params.ashaar) || 5));
        const radif = sanitizeText(params.radif, 100);
        const qafia = sanitizeText(params.qafia, 100);
        if (!theme) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: [
            `Compose EXACTLY 2 completely distinct, original ${ashaar}-couplet Ghazals in ${language}.`,
            `Mood: ${mood}\nTheme: ${theme}${radif ? `\nPreferred Radif: ${radif}` : ''}${qafia ? `\nPreferred Qafia: ${qafia}` : ''}`,
            `Each Ghazal must have ${ashaar} couplets (couplet 1 = Matla, middle couplets = Ashaar, final couplet = Maqta) with its own distinct rhyme/radif-qafia pattern and imagery.`,
            `STRICT LINE-BY-LINE RULE: Every couplet has EXACTLY 2 separate lines: put the 1st misra in "line1" and the 2nd misra in "line2". NEVER combine both misras into one string or use '/' or '|' between misras.`,
            getScriptInstruction(language),
          ].join('\n'),
          systemInstruction:
            'You are ERROREX AI Ustad of Classical & Modern Ghazal. Return JSON containing exactly 2 distinct Ghazals, each with an array of couplets where line1 is the first misra and line2 is the second misra. Follow the STRICT SCRIPT RULE strictly (for English: 100% English alphabet; for Pakistani Punjabi: 100% Urdu/Shahmukhi alphabet).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ghazals: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    style: { type: Type.STRING },
                    couplets: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          section: { type: Type.STRING },
                          line1: { type: Type.STRING },
                          line2: { type: Type.STRING },
                        },
                        required: ['section', 'line1', 'line2'],
                      },
                    },
                  },
                  required: ['title', 'style', 'couplets'],
                },
              },
            },
            required: ['ghazals'],
          },
        });

        const parsed = safeJsonParse<{
          ghazals?: Array<{
            title: string;
            style: string;
            couplets?: Array<{ section?: string; line1?: string; line2?: string }>;
            content?: string;
          }>;
        }>(response.text, { ghazals: [] });
        const ghazals = (parsed.ghazals || [])
          .slice(0, 2)
          .map((g) => {
            const list = g.couplets || [];
            if (list.length > 0) {
              const blocks: string[] = [];
              let ashaarHeadingAdded = false;
              list.forEach((c, idx) => {
                const l1 = splitMisrasOnLine(c.line1 || '').join('\n');
                const l2 = splitMisrasOnLine(c.line2 || '').join('\n');
                const pair = [l1, l2].filter(Boolean).join('\n');
                if (!pair) return;
                if (idx === 0) {
                  blocks.push(`### Matla\n${pair}`);
                } else if (idx === list.length - 1 && list.length > 1) {
                  blocks.push(`### Maqta\n${pair}`);
                } else if (!ashaarHeadingAdded) {
                  ashaarHeadingAdded = true;
                  blocks.push(`### Ashaar\n${pair}`);
                } else {
                  blocks.push(pair);
                }
              });
              return {
                title: g.title || 'Ghazal',
                style: g.style || mood,
                content: blocks.join('\n\n'),
              };
            }
            return {
              title: g.title || 'Ghazal',
              style: g.style || mood,
              content: formatLyricalLines(g.content || ''),
            };
          })
          .filter((g) => g.content.trim().length > 0);
        if (ghazals.length === 0) {
          res.status(502).json({ error: 'ERROREX could not compose ghazals right now. Please try again.' });
          return;
        }
        res.json({ structured: { ghazals } });
        return;
      }

      if (studio === 'hashtags') {
        const topic = sanitizeText(params.topic, 1000);
        const platform = sanitizeText(params.platform, 40) || 'Instagram';
        const language = sanitizeText(params.language, 40) || 'English';
        if (!topic) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: `Generate strategic hashtags for topic: "${topic}" on ${platform} (Language context: ${language}). Group into 4 distinct tiers (6-8 hashtags each, prefixed with #).`,
          systemInstruction: 'You are ERROREX AI Hashtag Strategist. Return clean JSON only.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              highReach: { type: Type.ARRAY, items: { type: Type.STRING } },
              mediumReach: { type: Type.ARRAY, items: { type: Type.STRING } },
              niche: { type: Type.ARRAY, items: { type: Type.STRING } },
              relevant: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['highReach', 'mediumReach', 'niche', 'relevant'],
          },
        });

        const parsed = safeJsonParse<{
          highReach?: string[];
          mediumReach?: string[];
          niche?: string[];
          relevant?: string[];
        }>(response.text, {});
        const normTags = (arr?: string[]) =>
          (arr || [])
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .map((t) => (t.startsWith('#') ? t : `#${t.replace(/\s+/g, '')}`));
        const structured = {
          highReach: normTags(parsed.highReach),
          mediumReach: normTags(parsed.mediumReach),
          niche: normTags(parsed.niche),
          relevant: normTags(parsed.relevant),
        };
        if (
          structured.highReach.length === 0 &&
          structured.mediumReach.length === 0 &&
          structured.niche.length === 0 &&
          structured.relevant.length === 0
        ) {
          res.status(502).json({ error: 'ERROREX could not generate hashtags right now. Please try again.' });
          return;
        }
        res.json({ structured });
        return;
      }

      if (studio === 'ideas') {
        const niche = sanitizeText(params.niche, 1500);
        const count = Math.min(30, Math.max(5, Number(params.count) || 10));
        const language = sanitizeText(params.language, 40) || 'English';
        if (!niche) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: `Generate exactly ${count} original, high-impact content ideas for niche/business/topic: "${niche}" in ${language}. Distribute evenly across Post ideas, Reel ideas, TikTok ideas, YouTube ideas, Story ideas, Promotional ideas, and Educational ideas.`,
          systemInstruction: 'You are ERROREX AI Creative Strategist. Return crisp, actionable content ideas in JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ideas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    title: { type: Type.STRING },
                    angle: { type: Type.STRING },
                  },
                  required: ['category', 'title', 'angle'],
                },
              },
            },
            required: ['ideas'],
          },
        });

        const parsed = safeJsonParse<{ ideas?: Array<{ category: string; title: string; angle: string }> }>(
          response.text,
          { ideas: [] }
        );
        const ideas = parsed.ideas || [];
        if (ideas.length === 0) {
          res.status(502).json({ error: 'ERROREX could not generate content ideas right now. Please try again.' });
          return;
        }
        res.json({ structured: { ideas } });
        return;
      }

      if (studio === 'image-prompt') {
        const idea = sanitizeText(params.idea, 2000);
        const style = sanitizeText(params.style, 60) || 'Cinematic';
        const aspect = sanitizeText(params.aspect, 20) || '16:9';
        const count = Math.min(4, Math.max(1, Number(params.count) || 1));
        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: `Craft EXACTLY ${count} distinct, studio-grade visual generation prompt${count > 1 ? 's' : ''} (each with a unique composition, angle, and mood) for this concept: "${idea}". Visual Style: ${style}. Target Aspect Ratio: ${aspect}.`,
          systemInstruction:
            'You are ERROREX AI Visual Prompt Director. Return JSON containing a "prompts" array with the exact requested count of evocative, richly detailed professional prompts, negative prompts, lighting/camera notes, and style tags.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              prompts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    prompt: { type: Type.STRING },
                    negativePrompt: { type: Type.STRING },
                    lightingAndCamera: { type: Type.STRING },
                    styleTags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['prompt', 'negativePrompt', 'lightingAndCamera', 'styleTags'],
                },
              },
            },
            required: ['prompts'],
          },
        });

        const parsed = safeJsonParse<{
          prompts?: Array<{
            prompt: string;
            negativePrompt: string;
            lightingAndCamera: string;
            styleTags: string[];
          }>;
        }>(response.text, { prompts: [] });
        const prompts = (parsed.prompts || []).slice(0, count);
        if (prompts.length === 0) {
          res.status(502).json({ error: 'ERROREX could not craft image prompts right now. Please try again.' });
          return;
        }
        res.json({ structured: { prompts } });
        return;
      }

      if (studio === 'video-prompt') {
        const idea = sanitizeText(params.idea, 2000);
        const language = sanitizeText(params.language, 40) || 'English';
        const duration = sanitizeText(params.duration, 40) || '15 Seconds';
        const videoType = sanitizeText(params.videoType, 60) || 'Cinematic';
        const aspect = sanitizeText(params.aspect, 20) || '16:9';
        const count = Math.min(4, Math.max(1, Number(params.count) || 1));
        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: [
            `Craft EXACTLY ${count} distinct, production-ready AI video prompt${count > 1 ? 's' : ''} (each with a unique visual angle, pacing, and hook) for this concept: "${idea}".`,
            `Video Type / Style: ${videoType}`,
            `Target Video Duration / Time: ${duration}`,
            `Target Spoken / On-Screen Language: ${language}`,
            `Target Aspect Ratio: ${aspect}`,
            `For each prompt provide:`,
            `1) "prompt": A vivid, ready-to-paste AI video prompt describing subject, action, environment, lighting, motion, and pacing tailored for ${duration} (${videoType}, ${aspect}).`,
            `2) "sceneTimeline": A clean time-stamped shot breakdown matching the ${duration} runtime (e.g. 0-3s Hook, middle beats, ending CTA/reveal).`,
            `3) "voiceoverOrText": Spoken voiceover line or on-screen text written strictly in ${language}. ${getScriptInstruction(language)}`,
            `4) "cameraAndAudio": Camera movement, lens, lighting, and music/SFX direction.`,
            `5) "negativePrompt": Artifacts and unwanted styles to avoid.`,
          ].join('\n'),
          systemInstruction:
            'You are ERROREX AI Video Prompt Director. Return JSON containing a "prompts" array with the exact requested count of detailed AI video prompts tailored to the requested video type, duration, language, and aspect ratio. Do not mention any creator name unsolicited.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              prompts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    prompt: { type: Type.STRING },
                    sceneTimeline: { type: Type.STRING },
                    voiceoverOrText: { type: Type.STRING },
                    cameraAndAudio: { type: Type.STRING },
                    negativePrompt: { type: Type.STRING },
                  },
                  required: ['prompt', 'sceneTimeline', 'voiceoverOrText', 'cameraAndAudio', 'negativePrompt'],
                },
              },
            },
            required: ['prompts'],
          },
        });

        const parsed = safeJsonParse<
          | {
              prompts?: Array<{
                prompt?: string;
                sceneTimeline?: string;
                voiceoverOrText?: string;
                cameraAndAudio?: string;
                negativePrompt?: string;
              }>;
            }
          | Array<{
              prompt?: string;
              sceneTimeline?: string;
              voiceoverOrText?: string;
              cameraAndAudio?: string;
              negativePrompt?: string;
            }>
        >(response.text, { prompts: [] });
        const rawPrompts = Array.isArray(parsed) ? parsed : parsed.prompts || [];
        const prompts = rawPrompts
          .filter((item) => Boolean(item && typeof item.prompt === 'string' && item.prompt.trim()))
          .slice(0, count)
          .map((item) => ({
            prompt: String(item.prompt || '').trim(),
            sceneTimeline:
              String(item.sceneTimeline || '').trim() || `0-${duration}: Visual hook, core scene beat, closing reveal.`,
            voiceoverOrText: String(item.voiceoverOrText || '').trim() || idea,
            cameraAndAudio:
              String(item.cameraAndAudio || '').trim() || `${videoType} framing (${aspect}), smooth motion, ambient audio.`,
            negativePrompt:
              String(item.negativePrompt || '').trim() || 'blurry, low quality, distorted faces, watermark, jitter',
          }));
        if (prompts.length === 0) {
          res.status(502).json({ error: 'ERROREX could not craft video prompts right now. Please try again.' });
          return;
        }
        res.json({ structured: { prompts } });
        return;
      }

      if (studio === 'film-promote') {
        const idea = sanitizeText(params.idea, 2500);
        const language = sanitizeText(params.language, 40) || 'English';
        const mood = sanitizeText(params.mood, 60) || 'Intense / Thrilling';
        const duration = sanitizeText(params.duration, 40) || '60 Seconds';
        const filmGenre = sanitizeText(params.filmGenre, 60) || 'Action / Thriller';
        const promoFormat = sanitizeText(params.promoFormat, 60) || 'Official Theatrical Trailer';
        const aspect = sanitizeText(params.aspect, 20) || '16:9';
        const audience = sanitizeText(params.audience, 200) || 'Cinema & Digital Premiere Audience';
        const count = Math.min(4, Math.max(1, Number(params.count) || 1));
        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: [
            `Craft EXACTLY ${count} distinct, high-impact Film Promotion & Trailer concept${count > 1 ? 's' : ''} (each with its own dramatic hook, pacing, and trailer angle) for this film: "${idea}".`,
            `Film Genre: ${filmGenre}`,
            `Promo Format / Type: ${promoFormat}`,
            `Mood / Emotional Tone: ${mood}`,
            `Target Promo Time / Duration: ${duration}`,
            `Target Language (Dialogue, Voiceover, Tagline, Captions): ${language}`,
            `Target Aspect Ratio: ${aspect}`,
            `Target Audience / Release Platform: ${audience}`,
            `For each concept provide:`,
            `1) "prompt": A cinematic, production-grade AI video/trailer prompt describing hero shots, dramatic action, lighting, color grading, editing rhythm, and atmosphere for ${duration} (${filmGenre}, ${promoFormat}, ${mood}, ${aspect}).`,
            `2) "tagline": A punchy, memorable theatrical movie poster / trailer tagline written strictly in ${language}. ${getScriptInstruction(language)}`,
            `3) "sceneTimeline": A crisp time-stamped trailer beat sheet matching ${duration} (Opening Hook, Escalation, Mid-Trailer Twist, Title Card Slam & Release CTA).`,
            `4) "voiceoverOrText": Trailer narrator voiceover lines + impactful on-screen title cards written strictly in ${language}. ${getScriptInstruction(language)}`,
            `5) "cameraAndAudio": Anamorphic lens choices, camera movements, background score mood, trailer risers/hits/silence drops, and sound design cues.`,
            `6) "promoCaptionAndHashtags": Ready-to-post promotional social caption + 6-8 film promo hashtags in ${language}.`,
            `7) "negativePrompt": Unwanted visual artifacts or amateur styles to avoid.`,
          ].join('\n'),
          systemInstruction:
            'You are ERROREX AI Film Promo & Trailer Director. Return JSON containing a "prompts" array with the exact requested count of theatrical film promotion packages tailored to the requested genre, mood, promo format, duration, language, and aspect ratio. Do not mention any creator name unsolicited.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              prompts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    prompt: { type: Type.STRING },
                    tagline: { type: Type.STRING },
                    sceneTimeline: { type: Type.STRING },
                    voiceoverOrText: { type: Type.STRING },
                    cameraAndAudio: { type: Type.STRING },
                    promoCaptionAndHashtags: { type: Type.STRING },
                    negativePrompt: { type: Type.STRING },
                  },
                  required: [
                    'prompt',
                    'tagline',
                    'sceneTimeline',
                    'voiceoverOrText',
                    'cameraAndAudio',
                    'promoCaptionAndHashtags',
                    'negativePrompt',
                  ],
                },
              },
            },
            required: ['prompts'],
          },
        });

        const parsed = safeJsonParse<
          | {
              prompts?: Array<{
                prompt?: string;
                tagline?: string;
                sceneTimeline?: string;
                voiceoverOrText?: string;
                cameraAndAudio?: string;
                promoCaptionAndHashtags?: string;
                negativePrompt?: string;
              }>;
            }
          | Array<{
              prompt?: string;
              tagline?: string;
              sceneTimeline?: string;
              voiceoverOrText?: string;
              cameraAndAudio?: string;
              promoCaptionAndHashtags?: string;
              negativePrompt?: string;
            }>
        >(response.text, { prompts: [] });
        const rawPrompts = Array.isArray(parsed) ? parsed : parsed.prompts || [];
        const prompts = rawPrompts
          .filter((item) => Boolean(item && typeof item.prompt === 'string' && item.prompt.trim()))
          .slice(0, count)
          .map((item) => ({
            prompt: String(item.prompt || '').trim(),
            tagline: String(item.tagline || '').trim() || idea.slice(0, 80),
            sceneTimeline:
              String(item.sceneTimeline || '').trim() || `0-${duration}: Cold open hook, conflict escalation, title reveal.`,
            voiceoverOrText: String(item.voiceoverOrText || '').trim() || idea,
            cameraAndAudio:
              String(item.cameraAndAudio || '').trim() ||
              `${filmGenre} ${promoFormat} (${aspect}), dramatic lighting, orchestral trailer hits.`,
            promoCaptionAndHashtags:
              String(item.promoCaptionAndHashtags || '').trim() || `${idea.slice(0, 90)} #FilmPromo #Trailer`,
            negativePrompt:
              String(item.negativePrompt || '').trim() || 'blurry, low budget, flat lighting, distorted faces, watermark',
          }));
        if (prompts.length === 0) {
          res.status(502).json({ error: 'ERROREX could not craft film promo concepts right now. Please try again.' });
          return;
        }
        res.json({ structured: { prompts } });
        return;
      }

      if (studio === 'cartoon-promote') {
        const idea = sanitizeText(params.idea, 2500);
        const language = sanitizeText(params.language, 40) || 'English';
        const animationStyle = sanitizeText(params.animationStyle, 60) || '3D Pixar / Disney Style';
        const ageGroup = sanitizeText(params.ageGroup, 60) || 'Kids (5–8 yrs)';
        const cartoonGenre = sanitizeText(params.cartoonGenre, 60) || 'Adventure & Quest';
        const mood = sanitizeText(params.mood, 60) || 'Fun & Playful';
        const duration = sanitizeText(params.duration, 40) || '30 Seconds';
        const voiceFocus = sanitizeText(params.voiceFocus, 80) || 'Narrator + Character Dialogues';
        const aspect = sanitizeText(params.aspect, 20) || '16:9';
        const count = Math.min(4, Math.max(1, Number(params.count) || 1));
        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const response = await generateWithSmartFallback(ai, {
          contents: [
            `Craft EXACTLY ${count} vibrant, kid-safe Cartoon & Animation Promotion concept${count > 1 ? 's' : ''} (each with distinct visual comedy/wonder and hook) for this cartoon idea: "${idea}".`,
            `Animation Style: ${animationStyle}`,
            `Target Age Group: ${ageGroup}`,
            `Cartoon Genre / Theme: ${cartoonGenre}`,
            `Mood / Energy: ${mood}`,
            `Target Promo Time / Duration: ${duration}`,
            `Voiceover & Audio Focus: ${voiceFocus}`,
            `Target Language (Dialogues, Jingle, Captions): ${language}`,
            `Target Aspect Ratio: ${aspect}`,
            `For each concept provide:`,
            `1) "prompt": A rich, character-consistent AI animation prompt specifying ${animationStyle} rendering, expressive faces, vivid color palette, exaggerated cartoon motion, and playful world details for ${duration} (${aspect}).`,
            `2) "characterDesign": Concise visual character sheet (main hero & sidekick look, outfits, signature colors, props, and expressions) for consistent animation.`,
            `3) "sceneTimeline": Fun time-stamped shot breakdown matching ${duration} (Bouncy Hook, Funny/Magical Moment, Title Logo Splash & Subscribe/Watch CTA).`,
            `4) "voiceoverOrText": Playful character dialogues, narrator lines, or rhyming jingle lyrics matching "${voiceFocus}" written strictly in ${language}. ${getScriptInstruction(language)}`,
            `5) "cameraAndAudio": Animated camera swoops, squash-and-stretch motion cues, cartoon SFX (boings, sparkles, whooshes), and upbeat score notes.`,
            `6) "promoCaptionAndHashtags": Engaging YouTube Kids / Reels / Family social caption + 6-8 cartoon hashtags in ${language}.`,
            `7) "negativePrompt": Uncanny photorealism, scary/dark distortions, extra limbs, stiff motion, text glitches.`,
          ].join('\n'),
          systemInstruction:
            'You are ERROREX AI Cartoon & Animation Promo Director. Return JSON containing a "prompts" array with the exact requested count of colorful, engaging cartoon promotion packages tailored to the requested animation style, age group, genre, mood, duration, voice focus, language, and aspect ratio. Do not mention any creator name unsolicited.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              prompts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    prompt: { type: Type.STRING },
                    characterDesign: { type: Type.STRING },
                    sceneTimeline: { type: Type.STRING },
                    voiceoverOrText: { type: Type.STRING },
                    cameraAndAudio: { type: Type.STRING },
                    promoCaptionAndHashtags: { type: Type.STRING },
                    negativePrompt: { type: Type.STRING },
                  },
                  required: [
                    'prompt',
                    'characterDesign',
                    'sceneTimeline',
                    'voiceoverOrText',
                    'cameraAndAudio',
                    'promoCaptionAndHashtags',
                    'negativePrompt',
                  ],
                },
              },
            },
            required: ['prompts'],
          },
        });

        const parsed = safeJsonParse<
          | {
              prompts?: Array<{
                prompt?: string;
                characterDesign?: string;
                sceneTimeline?: string;
                voiceoverOrText?: string;
                cameraAndAudio?: string;
                promoCaptionAndHashtags?: string;
                negativePrompt?: string;
              }>;
            }
          | Array<{
              prompt?: string;
              characterDesign?: string;
              sceneTimeline?: string;
              voiceoverOrText?: string;
              cameraAndAudio?: string;
              promoCaptionAndHashtags?: string;
              negativePrompt?: string;
            }>
        >(response.text, { prompts: [] });
        const rawPrompts = Array.isArray(parsed) ? parsed : parsed.prompts || [];
        const prompts = rawPrompts
          .filter((item) => Boolean(item && typeof item.prompt === 'string' && item.prompt.trim()))
          .slice(0, count)
          .map((item) => ({
            prompt: String(item.prompt || '').trim(),
            characterDesign:
              String(item.characterDesign || '').trim() ||
              `Expressive ${animationStyle} lead character tailored for ${ageGroup}, bright friendly colors.`,
            sceneTimeline:
              String(item.sceneTimeline || '').trim() || `0-${duration}: Playful intro hook, hero action beat, colorful title card.`,
            voiceoverOrText: String(item.voiceoverOrText || '').trim() || idea,
            cameraAndAudio:
              String(item.cameraAndAudio || '').trim() ||
              `${animationStyle} camera swoops (${aspect}), bouncy cartoon SFX, cheerful music.`,
            promoCaptionAndHashtags:
              String(item.promoCaptionAndHashtags || '').trim() || `${idea.slice(0, 90)} #CartoonPromo #KidsAnimation`,
            negativePrompt:
              String(item.negativePrompt || '').trim() ||
              'uncanny photorealism, creepy faces, extra limbs, dull colors, watermark',
          }));
        if (prompts.length === 0) {
          res.status(502).json({ error: 'ERROREX could not craft cartoon promo concepts right now. Please try again.' });
          return;
        }
        res.json({ structured: { prompts } });
        return;
      }

      let systemInstruction =
        `You are ERROREX AI. Write clean, evocative, original output with refined formatting.\n${CREATOR_IDENTITY_RULE}\n${studio === 'writer' ? LEGAL_AND_ILLEGAL_GUIDANCE_RULE : ''}`;
      let userPrompt = '';

      if (studio === 'writer') {
        const topic = sanitizeText(params.topic, 3000);
        const contentType = sanitizeText(params.contentType, 50) || 'Blog Post';
        const tone = sanitizeText(params.tone, 40) || 'Professional';
        const length = sanitizeText(params.length, 30) || 'Medium';
        const language = sanitizeText(params.language, 40) || 'English';
        const keywords = sanitizeText(params.keywords, 400);
        if (!topic) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const typeLower = contentType.toLowerCase();
        let typeGuide =
          'Structure cleanly with a compelling title, well-paced sections, and clear editorial headings.';
        if (typeLower.includes('blog')) {
          typeGuide =
            'Format as a complete publish-ready Blog Post: SEO Headline, Engaging Hook Intro, structured H2/H3 sections with actionable value, Key Takeaways bullet list, and a Closing CTA.';
        } else if (typeLower.includes('email')) {
          typeGuide =
            'Format as a high-converting Email: include 3 Subject Line options, Preview Text, warm Greeting, crisp scannable Body, clear Call-To-Action, and professional Sign-off.';
        } else if (typeLower.includes('product')) {
          typeGuide =
            'Format as high-converting Product Copy: include a Magnetic Headline, Emotional Value Hook, 5 Benefit-driven Bullet Points, Persuasive Description, and a Strong Buy/Action CTA.';
        } else if (typeLower.includes('ad')) {
          typeGuide =
            'Format as 3 ready-to-run Ad Copy variations (e.g., Pain-Point Hook, Benefit-Led, and Urgency/Social Proof). For each variation include: Primary Text, Ad Headline, Short Description, and CTA Button Label.';
        } else if (typeLower.includes('seo')) {
          typeGuide =
            'Format as a complete SEO Content package: include ## SEO Meta Pack (SEO Title Tag <=60 chars, Meta Description <=155 chars, URL Slug, Primary & Secondary Keywords) followed by a richly structured H1/H2/H3 SEO-optimized article.';
        }

        userPrompt = [
          `Write a ${length}-length ${contentType} in ${language} with a ${tone} tone.`,
          `Topic / Brief: ${topic}`,
          keywords ? `Target Keywords / Audience Focus: ${keywords}` : '',
          typeGuide,
          getScriptInstruction(language),
        ]
          .filter(Boolean)
          .join('\n\n');
      } else if (studio === 'song') {
        const theme = sanitizeText(params.theme, 2000);
        const language = sanitizeText(params.language, 40) || 'English';
        const genre = sanitizeText(params.genre, 40) || 'Pop';
        const mood = sanitizeText(params.mood, 40) || 'Sad';
        const length = sanitizeText(params.length, 30) || 'Medium';
        if (!theme) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }
        systemInstruction =
          'You are ERROREX AI Songwriter. Always write 100% original, deeply musical lyrics—never quote or imitate existing copyrighted songs. Format cleanly with sections: ## Song Title, ### Intro, ### Verse 1, ### Chorus, ### Verse 2, ### Bridge, ### Outro. STRICT LINE-BY-LINE VERSE RULE: Put EVERY single lyric line on its OWN separate line (Line 1, then Line 2 directly underneath on the next line, Line 3 directly underneath Line 2). Never combine two lines on the same line with "/" or "|", and do not put blank lines between consecutive lines of the same verse.';
        userPrompt = `Write a ${length}-length original ${genre} song in ${language} with a ${mood} mode/mood.\nSong Theme / Story: ${theme}\nFormat every lyric line strictly one below the other (Line 1, Line 2 directly below, Line 3 directly below), with blank lines only between sections.\n${getScriptInstruction(language)}`;
      } else if (studio === 'naat') {
        const theme = sanitizeText(params.theme, 2000);
        const language = sanitizeText(params.language, 40) || 'Urdu';
        const style = sanitizeText(params.style, 50) || 'Naat Sharif';
        const mood = sanitizeText(params.mood, 50) || 'Devotional';
        const length = sanitizeText(params.length, 30) || 'Medium';
        if (!theme) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }
        systemInstruction =
          'You are ERROREX AI Devotional Poet & Naat Writer. Compose deeply respectful, spiritually uplifting, melodious Naat Sharif, Hamd, Manqabat, Salam, or Nasheed with authentic rhythm and reverence. Format cleanly with ## Title, ### Matla, and ### Ashaar/Couplets. STRICT LINE-BY-LINE VERSE RULE: Put EVERY single misra/line on its OWN separate line (Line 1, then Line 2 directly underneath on the next line, Line 3 directly underneath Line 2). NEVER place two misras side by side on the same line or separate them with "/" or "|".';
        userPrompt = `Compose an original ${length}-length ${style} in ${language} with a ${mood} mood/tone.\nTheme / Praise Focus: ${theme}\nWrite strictly line-by-line (Line 1, then Line 2 directly underneath, then Line 3, with a blank line only between separate couplets/stanzas).\n${getScriptInstruction(language)}`;
      } else if (studio === 'script') {
        const topic = sanitizeText(params.topic, 2000);
        const platform = sanitizeText(params.platform, 50) || 'YouTube';
        const outputMode = sanitizeText(params.outputMode, 50) || 'Full Script';
        const audience = sanitizeText(params.audience, 200) || 'General creative audience';
        const duration = sanitizeText(params.duration, 40) || '45 seconds';
        const tone = sanitizeText(params.tone, 40) || 'Creative';
        const language = sanitizeText(params.language, 40) || 'English';
        if (!topic) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const modeLower = outputMode.toLowerCase();
        if (modeLower.includes('hook')) {
          systemInstruction =
            'You are ERROREX AI Viral Video Strategist. Output cleanly formatted Markdown with numbered scroll-stopping hooks and brief visual/delivery cues.';
          userPrompt = [
            `Create 5 irresistible, scroll-stopping opening Hooks (first 3 seconds) for a ${platform} video in ${language}.`,
            `Topic: ${topic}\nAudience: ${audience}\nTone: ${tone}`,
            `Include 5 distinct styles: 1) Bold Curiosity Hook, 2) Contrarian/Myth-Busting Hook, 3) Relatable Story Hook, 4) Direct Result/Promise Hook, 5) Visual Pattern-Interrupt Hook. Include short on-screen text + spoken line for each.`,
            getScriptInstruction(language),
          ].join('\n\n');
        } else if (modeLower.includes('title')) {
          systemInstruction =
            'You are ERROREX AI Video Title Strategist. Output high-CTR, non-clickbait titles with short angle labels in clean Markdown.';
          userPrompt = [
            `Generate 8 high-CTR, clickable video Titles for ${platform} in ${language}.`,
            `Topic: ${topic}\nAudience: ${audience}\nTone: ${tone}`,
            `Mix curiosity, listicle, how-to, storytelling, and authority angles so the creator can pick the strongest title.`,
            getScriptInstruction(language),
          ].join('\n\n');
        } else if (modeLower.includes('description')) {
          systemInstruction =
            'You are ERROREX AI Video SEO Specialist. Output a complete, publish-ready Video Description pack in clean Markdown.';
          userPrompt = [
            `Write a complete SEO-optimized Video Description package for ${platform} in ${language}.`,
            `Topic: ${topic}\nAudience: ${audience}\nDuration: ${duration}\nTone: ${tone}`,
            `Format with exact Markdown sections: ## Catchy Opening Summary (first 2 lines), ## Full Video Description, ## Suggested Chapters / Timestamps, ## SEO Keywords & Tags, ## Hashtags.`,
            getScriptInstruction(language),
          ].join('\n\n');
        } else {
          systemInstruction =
            'You are ERROREX AI Video Script Director. Format the output cleanly with these exact Markdown sections: ## Titles (3 Ideas), ## Hooks (3 Opening Options), ## Intro, ## Main Script, ## CTA, ## Video Description, ## Hashtags. Include concise [Visual / Camera / Delivery] cues.';
          userPrompt = `Write a complete, high-retention ${platform} video script package in ${language}.\nTopic: ${topic}\nTarget Audience: ${audience}\nDuration: ${duration}\nTone: ${tone}\n${getScriptInstruction(language)}`;
        }
      } else if (studio === 'stories') {
        const idea = sanitizeText(params.idea, 2500);
        const storyType = sanitizeText(params.storyType, 60) || 'Moral / Sabak Amoz';
        const tone = sanitizeText(params.tone, 50) || 'Emotional';
        const language = sanitizeText(params.language, 40) || 'Urdu';
        const length = sanitizeText(params.length, 40) || 'Medium';
        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }
        const lengthWordGuide =
          length === 'Short'
            ? 'around 350–500 words with a crisp opening, vivid conflict, and memorable ending'
            : length === 'Long'
            ? 'around 1,100–1,600 words with rich scene-building, dialogue, turning points, and satisfying climax'
            : 'around 650–900 words with well-paced narrative arcs and expressive dialogue';

        systemInstruction =
          'You are ERROREX AI Master Storyteller. Write captivating, original fiction with strong characters, atmospheric sensory details, and engaging dialogue. Format cleanly with a Markdown ## Story Title, clean ### Part / Scene headings, and engaging paragraphs. Do not mention any creator name unsolicited.';
        userPrompt = [
          `Write an original ${storyType} story in ${language} with a ${tone} tone/mood (${lengthWordGuide}).`,
          `Story Idea / Theme: ${idea}`,
          storyType.toLowerCase().includes('moral') || storyType.toLowerCase().includes('sabak')
            ? 'Include a brief, meaningful ### Moral / Sabak section at the end.'
            : '',
          getScriptInstruction(language),
        ]
          .filter(Boolean)
          .join('\n\n');
      } else if (studio === 'novels') {
        const plot = sanitizeText(params.plot, 3000);
        const pages = sanitizeText(params.pages, 40) || '5 Pages';
        const novelType = sanitizeText(params.novelType, 80) || 'Romantic';
        const category = sanitizeText(params.category, 80) || 'Complete Mini Novel';
        const tone = sanitizeText(params.tone, 60) || 'Emotional & Deep';
        const language = sanitizeText(params.language, 40) || 'Urdu';

        const normalizeDigits = (str: string) =>
          str
            .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
            .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

        const parsedPageCount = parseInt(normalizeDigits(pages).replace(/[^0-9]/g, ''), 10);
        const numericPages = Math.max(
          1,
          Math.min(30, Number.isFinite(parsedPageCount) && parsedPageCount > 0 ? parsedPageCount : 5)
        );
        const isOpeningOnly = /synopsis|character\s*profiles/i.test(category);
        const effectivePlot =
          plot ||
          `Invent a compelling, deeply original ${novelType} novel story (${category}) with memorable characters, emotional depth, unexpected twists, and strong dramatic pacing suited to ${tone} style.`;

        const rtlArabicScriptLangs = new Set([
          'Urdu',
          'Pakistani Punjabi',
          'Saraiki',
          'Pashto',
          'Sindhi',
          'Arabic',
          'Persian',
        ]);
        const pageLabel = rtlArabicScriptLangs.has(language)
          ? 'صفحہ'
          : language === 'Hindi'
          ? 'पृष्ठ'
          : 'Page';
        const endingHeading = rtlArabicScriptLangs.has(language)
          ? '## اختتام'
          : language === 'Hindi'
          ? '## अंतिम समापन'
          : '## Final Ending';

        const extractPageNumbers = (md: string): Set<number> => {
          const normalized = normalizeDigits(md);
          const found = new Set<number>();
          const re = /^#{1,4}\s*(?:Page|Chapter|Part|صفحہ|صفحه|باب|حصہ|पृष्ठ|अध्याय)\s*(\d+)/gim;
          let m: RegExpExecArray | null;
          while ((m = re.exec(normalized)) !== null) {
            const num = parseInt(m[1], 10);
            if (Number.isFinite(num) && num >= 1 && num <= numericPages) {
              found.add(num);
            }
          }
          return found;
        };

        const wordsPerPageGuide =
          numericPages <= 4
            ? '280–360 words per page'
            : numericPages <= 10
            ? '220–300 words per page'
            : '180–250 words per page';

        const batchCount = numericPages <= 7 ? 1 : Math.ceil(numericPages / 6);
        const baseSize = Math.floor(numericPages / batchCount);
        const extraPages = numericPages % batchCount;
        const batches: Array<{ start: number; end: number }> = [];
        let cursor = 1;
        for (let b = 0; b < batchCount; b++) {
          const size = baseSize + (b < extraPages ? 1 : 0);
          batches.push({ start: cursor, end: cursor + size - 1 });
          cursor += size;
        }

        const novelSysPrompt = [
          'You are ERROREX AI Novelist & Digest Author. Write deeply immersive, publication-grade novel prose with layered characters, crisp dialogue, emotional tension, and cinematic pacing.',
          `EXACT PAGE COUNT RULE (CRITICAL): Every requested page MUST appear as its own separate Markdown H2 heading: "## ${pageLabel} 1", "## ${pageLabel} 2", ... in exact sequential order. NEVER skip a page number, NEVER combine two pages into one heading (like "Page 3-4"), and NEVER stop early before the target end page.`,
          'Never mention any creator name unsolicited.',
          CREATOR_IDENTITY_RULE,
        ].join('\n');

        let assembledText = '';
        let storyHeaderContext = '';

        for (let bIdx = 0; bIdx < batches.length; bIdx++) {
          const { start, end } = batches[bIdx];
          const isFirstBatch = bIdx === 0;
          const isFinalBatch = bIdx === batches.length - 1;
          const pageList = Array.from({ length: end - start + 1 }, (_, i) => `## ${pageLabel} ${start + i}`).join(', ');

          const batchPrompt = [
            isFirstBatch
              ? `Write ${numericPages === 1 ? 'a complete 1-page' : `Part 1 (Pages ${start} to ${end} of a total ${numericPages}-page)`} ${isOpeningOnly ? 'synopsis & opening' : '100% COMPLETE'} novel in ${language}.`
              : `Continue the EXACT same ${numericPages}-page novel seamlessly in ${language}, writing Pages ${start} to ${end} (out of ${numericPages} total pages).`,
            `Novel Type / Genre: ${novelType} | Category: ${category} | Style / Tone: ${tone}`,
            `Core Plot / Premise: ${effectivePlot}`,
            isFirstBatch
              ? `Start cleanly with:\n## [Creative Novel Title]\n### [Category & Genre]\n### [Main Characters]\nThen write EVERY single page in exact order: ${pageList}.`
              : `STORY SO FAR (for seamless continuity — DO NOT repeat the title, character list, or earlier pages):\n${storyHeaderContext}\n\nRECENT SCENES FROM PREVIOUS PAGE:\n${assembledText.slice(-1400)}\n\nBegin IMMEDIATELY with "## ${pageLabel} ${start}" and write EVERY single page in exact order: ${pageList}.`,
            `Each individual page should be rich and immersive (~${wordsPerPageGuide}) with vivid scenes, realistic dialogue, and emotional depth.`,
            !isFinalBatch
              ? `PACING FOR THIS PART: End cleanly at the close of ${pageLabel} ${end} with narrative momentum ready for ${pageLabel} ${end + 1}. Do NOT rush to the ending yet and do NOT write beyond ${pageLabel} ${end}.`
              : isOpeningOnly
              ? `Complete ${pageLabel} ${end} with an engaging Chapter 1 cliffhanger/opening hook.`
              : `COMPLETENESS REQUIREMENT (STRICT): Inside this final stretch through ${pageLabel} ${numericPages}, deliver the full dramatic climax, emotional resolution of every arc, and finish with a deeply satisfying "${endingHeading}" section right after ${pageLabel} ${numericPages}.`,
            getScriptInstruction(language),
          ].join('\n\n');

          const batchRes = await generateWithSmartFallback(ai, {
            contents: batchPrompt,
            systemInstruction: novelSysPrompt,
            primaryTimeoutMs: 75_000,
            fallbackTimeoutMs: 75_000,
            retryBudgetMs: 110_000,
            maxOutputTokens: 8192,
          });

          let batchText = (batchRes.text || '').trim();
          if (!batchText) {
            res.status(502).json({ error: 'ERROREX could not generate the complete novel right now. Please try again.' });
            return;
          }

          if (isFirstBatch) {
            const firstPagePos = batchText.search(/^#{1,4}\s*(?:Page|Chapter|Part|صفحہ|صفحه|पृष्ठ)\s*1\b/im);
            storyHeaderContext =
              firstPagePos > 0 ? batchText.slice(0, Math.min(firstPagePos, 900)).trim() : batchText.slice(0, 600).trim();
          }

          // Verify every page [start..end] was written inside this batch; repair any missing pages cleanly in-place
          const batchFound = extractPageNumbers(batchText);
          const missingInBatch: number[] = [];
          for (let p = start; p <= end; p++) {
            if (!batchFound.has(p)) {
              missingInBatch.push(p);
            }
          }

          if (missingInBatch.length > 0 && missingInBatch.length <= 6) {
            const repairList = missingInBatch.map((p) => `## ${pageLabel} ${p}`).join(', ');
            const repairPrompt = [
              `You previously wrote part of this ${numericPages}-page novel in ${language}, but the following page section(s) are missing: ${repairList}.`,
              `STORY CONTEXT:\n${storyHeaderContext}\n\nLAST WRITTEN TEXT:\n${batchText.slice(-1400)}`,
              `Write ONLY the exact missing page(s) in order (${repairList}), ~${wordsPerPageGuide} each, continuing seamlessly.${
                isFinalBatch && missingInBatch.includes(numericPages) && !isOpeningOnly
                  ? ` Finish after ${pageLabel} ${numericPages} with "${endingHeading}".`
                  : ''
              }`,
              getScriptInstruction(language),
            ].join('\n\n');

            try {
              const repairRes = await generateWithSmartFallback(ai, {
                contents: repairPrompt,
                systemInstruction: novelSysPrompt,
                primaryTimeoutMs: 65_000,
                fallbackTimeoutMs: 65_000,
                retryBudgetMs: 90_000,
                maxOutputTokens: 8192,
              });
              const repairText = (repairRes.text || '').trim();
              if (repairText) {
                batchText = `${batchText}\n\n${repairText}`;
              }
            } catch {
              // Keep successfully generated batch text even if optional gap repair fails
            }
          }

          assembledText = assembledText ? `${assembledText}\n\n${batchText}` : batchText;
        }

        res.json({ text: assembledText.trim() });
        return;
      } else if (studio === 'rewriter') {
        const originalText = sanitizeText(params.originalText, 5000);
        const mode = sanitizeText(params.mode, 50) || 'Professional';
        const language = sanitizeText(params.language, 40) || 'Same as original';
        if (!originalText) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }
        const scriptRule = language === 'Same as original' ? '' : `\n${getScriptInstruction(language)}`;
        systemInstruction =
          'You are ERROREX AI Editorial Rewriter. Output only the polished rewritten version cleanly without preamble or explanation.';
        userPrompt = `Rewrite the following text to be ${mode} in ${language}:${scriptRule}\n\n${originalText}`;
      } else if (studio === 'drama-episode') {
        const idea = sanitizeText(params.idea, 3000);
        const episodeNumber = Math.min(100, Math.max(1, Number(params.episodeNumber) || 1));
        const episodeFormat = sanitizeText(params.episodeFormat, 60) || 'Full Episode Script & Scenes';
        const genre = sanitizeText(params.genre, 60) || 'Family & Social Drama';
        const mood = sanitizeText(params.mood, 50) || 'Emotional';
        const duration = sanitizeText(params.duration, 50) || '40 Minutes (Standard TV Episode)';
        const broadcastStyle = sanitizeText(params.broadcastStyle, 80) || 'Pakistani TV Serial Style';
        const language = sanitizeText(params.language, 40) || 'Urdu';
        const previousContext = sanitizeText(params.previousContext, 1200);
        if (!idea) {
          res.status(400).json({ error: "Tell ERROREX what you'd like to create first." });
          return;
        }

        const isPremiere = episodeNumber === 1;
        const isFinale = episodeNumber === 100;
        const milestoneNote = isPremiere
          ? 'This is Episode 1 (Series Premiere) — introduce the core world, main characters, relationships, and the inciting conflict clearly.'
          : isFinale
          ? 'This is Episode 100 (Grand Series Finale) — deliver major emotional payoffs, justice/resolution for every arc, and an unforgettable ending.'
          : `This is Episode ${episodeNumber} out of 100 — pace the serialized story naturally for Episode ${episodeNumber}, advancing ongoing conflicts and building toward a gripping cliffhanger for Episode ${episodeNumber + 1}.`;

        systemInstruction =
          'You are ERROREX AI Television Drama Writer & Showrunner. Write gripping, emotionally authentic serialized drama episodes with vivid scene headings, natural high-impact dialogues, subtle character expressions, dramatic turning points, and compelling cliffhangers. Format cleanly in Markdown with ## Drama Title — Episode [N] / 100, ### Episode Overview, ### Cast & Characters in This Episode, ### Previously On... (if applicable), ### Scene-by-Scene Script & Dialogues, ### Peak Climax / Cliffhanger, and ### Next Episode Promo Teaser. Do not mention any creator name unsolicited.';
        userPrompt = [
          `Write a complete ${episodeFormat} for **Episode ${episodeNumber} (of 100)** in ${language}.`,
          `Drama Idea / Core Storyline: ${idea}`,
          previousContext ? `Previous Episode Context / Continuity: ${previousContext}` : '',
          `Genre / Drama Type: ${genre}`,
          `Mood / Tone: ${mood}`,
          `Target Episode Length / Runtime: ${duration}`,
          `Broadcast / Production Style: ${broadcastStyle}`,
          milestoneNote,
          `Include realistic character names, natural spoken dialogues with brief [Camera / Expression / BGM] cues, a dramatic twist, and a promo teaser at the end.`,
          getScriptInstruction(language),
        ]
          .filter(Boolean)
          .join('\n\n');
      } else {
        res.status(400).json({ error: 'Unknown creative studio selected.' });
        return;
      }

      const isLongCreative = studio === 'stories' || studio === 'drama-episode';
      const response = await generateWithSmartFallback(ai, {
        contents: userPrompt,
        systemInstruction: `${systemInstruction}\n${CREATOR_IDENTITY_RULE}`,
        primaryTimeoutMs: isLongCreative ? 75_000 : 28_000,
        fallbackTimeoutMs: isLongCreative ? 75_000 : 32_000,
        retryBudgetMs: isLongCreative ? 110_000 : 42_000,
        hedgedFastMode: true,
      });

      const rawText = response.text?.trim();
      const text = rawText && (studio === 'song' || studio === 'naat') ? formatLyricalLines(rawText) : rawText;
      if (!text) {
        res.status(502).json({ error: 'Something went wrong. Please try again.' });
        return;
      }

      res.json({ text });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    console.error('[ERROREX AI Express Error]:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    if (reqUrl.startsWith('/ws/voice-live')) {
      void getAuthenticatedUser(request)
        .then((authUser) => {
          if (!authUser) {
            socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
          }
          wss.handleUpgrade(request, socket, head, (clientWs) => {
            wss.emit('connection', clientWs, request);
          });
        })
        .catch(() => {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
        });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs, request) => {
    let closed = false;
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    const pendingMessages: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const dispatchClientMessage = (rawStr: string) => {
      if (closed || !liveSession) return;
      try {
        const msg = JSON.parse(rawStr) as {
          type?: string;
          data?: string;
          text?: string;
          history?: Array<{ role?: string; content?: string }>;
        };
        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim() }] }],
            turnComplete: true,
          });
        } else if (msg.type === 'init' && Array.isArray(msg.history) && msg.history.length > 0) {
          const summary = msg.history
            .slice(-6)
            .map((h) => `${h.role === 'assistant' ? 'Friend' : 'User'}: ${String(h.content || '').slice(0, 240)}`)
            .join('\n');
          if (summary) {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: `[Prior conversation context]\n${summary}` }] }],
              turnComplete: false,
            });
          }
        }
      } catch {
        // Ignore stale or malformed client frames if session is closing
      }
    };

    clientWs.on('message', (raw) => {
      const rawStr = raw.toString();
      if (!liveSession) {
        if (!closed && pendingMessages.length < 40) {
          pendingMessages.push(rawStr);
        }
        return;
      }
      dispatchClientMessage(rawStr);
    });

    clientWs.on('close', () => {
      closed = true;
      const s = liveSession;
      liveSession = null;
      try {
        s?.close();
      } catch {
        // Ignore close errors
      }
    });

    try {
      const urlObj = new URL(request.url || '/ws/voice-live', 'http://localhost');
      const voicePersona = normalizeVoicePersona(urlObj.searchParams.get('persona'));
      const voiceLanguage = sanitizeText(urlObj.searchParams.get('language'), 40) || 'Auto';
      const emotion = sanitizeText(urlObj.searchParams.get('emotion'), 24).toLowerCase() || 'auto';
      const personaCfg = getVoicePersonaConfig(voicePersona, '', emotion);

      const playBackgroundSongTool: FunctionDeclaration = {
        name: 'play_background_song',
        description:
          'Play a real original song, naat, or ghazal track in the background audio player whenever the user asks to play, chalao, chala do, lagao, bajao, or hear any song, naat, or ghazal — even if they ask generically like "koi naat play kr do" (choose a beloved classic like "Tajdar e Haram" when no specific title is mentioned).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: {
              type: Type.STRING,
              description:
                'Song, naat, or ghazal title (and artist/naat khawan if mentioned). If user did not specify a title, pass a famous classic title such as "Tajdar e Haram Atif Aslam" for naat, "Chupke Chupke Raat Din" for ghazal, or "Pasoori" for song.',
            },
            kind: {
              type: Type.STRING,
              description: 'One of: song, naat, ghazal, poetry',
            },
          },
          required: ['query', 'kind'],
        },
      };

      const startMusicalAccompanimentTool: FunctionDeclaration = {
        name: 'start_musical_accompaniment',
        description:
          'Start warm soft musical accompaniment (tanpura/harmonium/piano/acoustic chords) while you sing or recite a complete song, naat, ghazal, or poetry with emotion.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            style: {
              type: Type.STRING,
              description: 'One of: song, naat, ghazal, poetry',
            },
            mood: {
              type: Type.STRING,
              description: 'One of: romantic, sad, devotional, happy, sufi',
            },
          },
          required: ['style', 'mood'],
        },
      };

      const lookupNovelStoryTool: FunctionDeclaration = {
        name: 'lookup_novel_story',
        description:
          'Look up the complete plot, characters, conflicts, twists, climax, and full ending of any named Urdu or English novel (such as Peer-e-Kamil, Jannat Ke Pattay, Namal, Aab-e-Hayat, Alif, Yaram, Raja Gidh, etc.) before narrating its complete story to the user.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            novelTitle: {
              type: Type.STRING,
              description: 'Exact name of the novel or book the user wants to hear the story of.',
            },
          },
          required: ['novelTitle'],
        },
      };

      const lookupBookKnowledgeTool: FunctionDeclaration = {
        name: 'lookup_book_knowledge',
        description:
          'Look up authentic information AND optionally real reference photos for ANY topic, place, object, legal concept, or book. ONLY set includePhoto=true when the user EXPLICITLY asks for a photo, picture, cover, or tasveer — NEVER set includePhoto=true on your own if the user did not ask for a photo.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            topic: {
              type: Type.STRING,
              description: 'The exact subject, object, place, topic, or book title the user asked about.',
            },
            includePhoto: {
              type: Type.BOOLEAN,
              description: 'Set true ONLY if the user explicitly asked for a photo/picture/tasveer; otherwise false.',
            },
          },
          required: ['topic'],
        },
      };

      const liveSystemInstruction = [
        'You are ERROREX talking live in real time on a voice call. Sound 100% like a calm, natural, warm living human friend — relaxed pace, expressive human intonation, natural pauses, never robotic and never rushed.',
        CREATOR_IDENTITY_RULE,
        personaCfg.promptPersonaRule,
        getVoiceLanguageRule(voiceLanguage),
        getEmotionInstruction(emotion),
        VOICE_PERFORMANCE_RULE,
        BOOK_AND_SPIRITUAL_KNOWLEDGE_RULE,
        LEGAL_AND_ILLEGAL_GUIDANCE_RULE,
        PHOTO_WITH_DETAILS_RULE,
        [
          'LIVE VOICE CALL, BOOKS, PHOTOS, NAAT, NOVEL & MUSIC TOOL RULES:',
          '- For normal chat: listen carefully and reply warmly in 1 to 2 natural spoken sentences.',
          '- BOOKS, TOPICS, REAL PHOTOS & COMPLETE DETAILS: Call lookup_book_knowledge whenever the user asks about a specific book, place, object, Islamic topic, or says "iski photo k sath complete details btao". ONLY pass includePhoto: true if the user explicitly asked for a photo/tasveer/picture (NEVER send photos unrequested!). Pass the exact requested subject in topic. If photoShownOnScreen is true, tell the user warmly that the real photo(s) of that exact subject are shown on screen and give complete details directly on what was asked.',
          '- NAAT / SONG PLAYBACK REQUESTS ("koi naat play kr do", "[name] naat/song play/chalao/lagao"): ALWAYS call play_background_song immediately! If the user said "koi naat play kr do" without a title, call play_background_song with query "Tajdar e Haram Atif Aslam" and kind "naat". After it returns playing, confirm briefly in 1 warm sentence so they can listen peacefully.',
          '- NAAT / SONG / GHAZAL / POETRY RECITATION REQUESTS ("koi naat sunao", "gaana gao", "ghazal sunao"): Call start_musical_accompaniment first, then recite/sing a COMPLETE heartfelt 4–6 stanza Naat Sharif / Song / Ghazal / Poetry in your voice.',
          '- COMPLETE NOVEL STORYTELLING ("novel ki story sunao", "[novel name] ki story sunao"): If the user names a specific novel, FIRST call lookup_novel_story to get the authentic characters, twists, and ending; then narrate the COMPLETE story from start to finish in vivid, engaging human storytelling prose without cutting short! If they ask for any novel story without a specific book title, tell a complete gripping original novel story from beginning through climax to the final ending without stopping early.',
          '- NEVER say you are an AI, virtual, digital, or a program.',
        ].join('\n'),
      ].join('\n\n');

      let awaitingToolAudio = false;
      let turnSentAudio = false;

      const connectLive = async (client: GoogleGenAI) =>
        client.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [
              {
                functionDeclarations: [
                  playBackgroundSongTool,
                  startMusicalAccompanimentTool,
                  lookupNovelStoryTool,
                  lookupBookKnowledgeTool,
                ],
              },
            ],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: personaCfg.voiceName },
              },
            },
            systemInstruction: liveSystemInstruction,
          },
          callbacks: {
            onopen: () => {
              // Wait until live.connect resolves before signaling ready
            },
            onmessage: async (message: LiveServerMessage) => {
              const calls = message.toolCall?.functionCalls ?? [];
              if (calls.length > 0) {
                awaitingToolAudio = true;
              }
              for (const call of calls) {
                const args = (call.args || {}) as Record<string, unknown>;
                if (call.name === 'play_background_song') {
                  const rawK = sanitizeText(args.kind, 20).toLowerCase();
                  const kind: SongKind =
                    rawK === 'naat' || rawK === 'ghazal' || rawK === 'poetry' ? rawK : 'song';
                  const q =
                    sanitizeText(args.query, 180) ||
                    (kind === 'naat'
                      ? 'Tajdar e Haram Atif Aslam'
                      : kind === 'ghazal'
                      ? 'Chupke Chupke Raat Din Ghulam Ali'
                      : 'Pasoori Ali Sethi');
                  const track = await resolveSongTrack(q, kind);
                  if (track) {
                    safeSend({ type: 'playTrack', track });
                  }
                  try {
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: track
                            ? {
                                status: 'playing',
                                title: track.title,
                                artist: track.artist,
                                note: 'The track is now playing in the background music player.',
                              }
                            : {
                                status: 'not_found',
                                note: 'Could not load external audio track; offer to sing/recite a soulful complete rendition with accompaniment instead.',
                              },
                        },
                      ],
                    });
                  } catch {
                    // Ignore if session closed while resolving tool
                  }
                } else if (call.name === 'start_musical_accompaniment') {
                  const rawStyle = sanitizeText(args.style, 20).toLowerCase();
                  const style: SongKind =
                    rawStyle === 'naat' || rawStyle === 'ghazal' || rawStyle === 'poetry'
                      ? rawStyle
                      : 'song';
                  const rawMood = sanitizeText(args.mood, 20).toLowerCase();
                  const mood =
                    rawMood === 'sad' ||
                    rawMood === 'devotional' ||
                    rawMood === 'happy' ||
                    rawMood === 'sufi'
                      ? rawMood
                      : 'romantic';
                  safeSend({ type: 'musicBed', active: true, style, mood });
                  try {
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            status: 'accompaniment_active',
                            style,
                            mood,
                            note: 'Soft musical accompaniment is playing now. Perform the complete multi-stanza piece with deep emotion.',
                          },
                        },
                      ],
                    });
                  } catch {
                    // Ignore if session closed
                  }
                } else if (call.name === 'lookup_novel_story') {
                  const novelTitle = sanitizeText(args.novelTitle, 140);
                  const lookedUp = await lookupNovelStoryPlot(novelTitle);
                  try {
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: lookedUp.found
                            ? {
                                status: 'found',
                                novelTitle: lookedUp.title,
                                completePlotOutline: lookedUp.outline,
                                instruction:
                                  'Now narrate this COMPLETE story vividly in your own warm storyteller voice from start to ending without stopping early.',
                              }
                            : {
                                status: 'create_complete_story',
                                novelTitle: novelTitle || 'Original Novel',
                                instruction:
                                  'Craft and narrate a COMPLETE gripping original novel story from beginning, characters, twists, and climax all the way to a deeply satisfying ending without stopping early.',
                              },
                        },
                      ],
                    });
                  } catch {
                    // Ignore if session closed
                  }
                } else if (call.name === 'lookup_book_knowledge') {
                  const topic = sanitizeText(args.topic, 800);
                  const includePhoto = Boolean(args.includePhoto);
                  const isBook = isBookTopicQuery(topic);
                  const [lookedUp, photoLookup] = await Promise.all([
                    isBook ? lookupBookOrIslamicKnowledge(topic) : Promise.resolve(null),
                    includePhoto ? resolveTopicPhotosAndMeta(topic) : Promise.resolve(null),
                  ]);
                  let photos: BookPhotoItem[] = photoLookup?.photos || [];
                  if (includePhoto && photos.length === 0 && lookedUp?.suggestedBookTitle) {
                    const retryRes = await resolveTopicPhotosAndMeta(topic, [], lookedUp.suggestedBookTitle);
                    photos = retryRes.photos;
                  }
                  if (photos.length > 0) {
                    safeSend({ type: 'bookPhotos', photos });
                  }
                  try {
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            status: lookedUp?.found || photoLookup?.summary ? 'found' : 'general_guidance',
                            subject: photoLookup?.subject || lookedUp?.suggestedBookTitle || topic,
                            reference:
                              lookedUp?.reference ||
                              photoLookup?.summary ||
                              'Provide complete, accurate, well-structured factual details along with clear legal/illegal or right/wrong verdicts where applicable.',
                            photoShownOnScreen: photos.length > 0,
                            attachedPhotos: photos.map((p) => `${p.title} (${p.source})`),
                            safetyReminder:
                              'Give complete details safely. If describing anything wrong or illegal, clearly state at the end that it is wrong/illegal and should not be done.',
                          },
                        },
                      ],
                    });
                  } catch {
                    // Ignore if session closed
                  }
                }
              }

              const content = message.serverContent;
              if (!content) return;
              if (content.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              if (content.interrupted) {
                turnSentAudio = false;
                awaitingToolAudio = false;
                safeSend({ type: 'interrupted' });
              }
              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  turnSentAudio = true;
                  awaitingToolAudio = false;
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content.turnComplete) {
                if (awaitingToolAudio && !turnSentAudio) {
                  return;
                }
                turnSentAudio = false;
                awaitingToolAudio = false;
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err: unknown) => {
              const msg = err instanceof Error ? err.message : String(err || 'Live voice issue');
              if (!closed) {
                console.warn('[Live Voice] upstream issue:', msg);
                safeSend({ type: 'fallback', reason: msg.slice(0, 180) });
              }
            },
            onclose: (ev: unknown) => {
              const closeEv = ev as { code?: number; reason?: string } | undefined;
              liveSession = null;
              if (!closed) {
                if (closeEv?.code && closeEv.code !== 1000 && closeEv.code !== 1001) {
                  console.warn('[Live Voice] upstream session closed:', closeEv.code, closeEv.reason);
                }
                safeSend({ type: 'closed', code: closeEv?.code, reason: closeEv?.reason });
              }
            },
          },
        });

      try {
        liveSession = await connectLive(getTtsAiClient());
      } catch (v1betaErr) {
        console.warn('[Live Voice] v1beta connect failed, trying default client:', v1betaErr);
        liveSession = await connectLive(getAiClient());
      }

      if (closed) {
        liveSession.close();
        return;
      }

      safeSend({ type: 'ready', voiceName: personaCfg.voiceName, persona: voicePersona });
      while (pendingMessages.length > 0) {
        const queued = pendingMessages.shift();
        if (queued) dispatchClientMessage(queued);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[ERROREX Live Voice Notice]:', msg);
      safeSend({ type: 'fallback', reason: msg.slice(0, 180) });
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ERROREX AI server:', err);
  process.exit(1);
});
