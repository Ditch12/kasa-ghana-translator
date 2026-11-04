import { createServer } from 'node:http';
import { readFile, stat, mkdir, appendFile } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGES, LIVE_CODES, getLanguage } from './public/data/languages.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

loadEnvFile();

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const KHAYA_API_KEY = (process.env.KHAYA_API_KEY || '').trim();
const KHAYA_MODE =
  (process.env.KHAYA_MODE || (KHAYA_API_KEY ? 'official' : 'demo')).toLowerCase();
const KHAYA_BASE_URL = (
  process.env.KHAYA_BASE_URL || 'https://translation-api.ghananlp.org'
).replace(/\/+$/, '');
const KHAYA_DEMO_URL = 'https://translate.ghananlp.org/api';
const GOOGLE_URL = 'https://translate.googleapis.com/translate_a/single';
const MAX_TEXT_LENGTH = 1000;
const MAX_TTS_LENGTH = 500;

const AI_BASE_URL = (process.env.AI_TRANSLATE_BASE_URL || '').replace(/\/+$/, '');
const AI_API_KEY = (process.env.AI_TRANSLATE_API_KEY || '').trim();
const AI_MODEL = (process.env.AI_TRANSLATE_MODEL || 'gpt-4o-mini').trim();
const AI_ENABLED = Boolean(AI_BASE_URL);

const LIVE_SET = new Set(LIVE_CODES);
const GOOGLE_CODES = new Map([
  ['twi', 'tw'],
  ['ewe', 'ee'],
  ['gaa', 'gaa'],
  ['en', 'en'],
]);
const KHAYA_CODES = new Set(['twi', 'fat', 'ewe', 'gaa', 'dag', 'gur', 'kus', 'en']);

const PROVIDER_LABELS = {
  google: 'Google Translate',
  khaya: 'Khaya AI',
  ai: 'Kasa AI bridge',
  pivot: 'Cross-language route',
};

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json'],
]);

/** @type {Map<string, {value: unknown, expires: number}>} */
const translationCache = new Map();
/** @type {Map<string, {value: Buffer, type: string, expires: number}>} */
const ttsCache = new Map();
/** @type {Map<string, number[]>} */
const rateBuckets = new Map();

function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (!existsSync(envPath)) return;
  const text = readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function apiError(res, status, code, message, details = {}) {
  json(res, status, { error: { code, message, ...details } });
}

async function readJsonBody(req, limit = 48 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const error = new Error('Request body is too large.');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.status = 400;
    throw error;
  }
}

function clientIp(req) {
  return (
    req.headers['cf-connecting-ip'] ||
    req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function checkRateLimit(req, points = 60, windowMs = 60_000) {
  const now = Date.now();
  const ip = clientIp(req);
  const recent = (rateBuckets.get(ip) || []).filter((time) => now - time < windowMs);
  if (recent.length >= points) return false;
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 2000) {
    for (const [key, times] of rateBuckets) {
      if (!times.length || now - times[times.length - 1] > windowMs * 2) {
        rateBuckets.delete(key);
      }
    }
  }
  return true;
}

function cacheGet(map, key) {
  const item = map.get(key);
  if (!item) return null;
  if (item.expires < Date.now()) {
    map.delete(key);
    return null;
  }
  return item;
}

function cacheSet(map, key, value, ttlMs, maxEntries) {
  if (map.size >= maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, { ...value, expires: Date.now() + ttlMs });
}

function languageLabel(code) {
  const language = getLanguage(code);
  return language ? language.name : code;
}

function normalizeLanguage(code) {
  const aliases = {
    eng: 'en',
    english: 'en',
    tw: 'twi',
    twi: 'twi',
    ak: 'twi',
    ee: 'ewe',
    ewe: 'ewe',
    gaa: 'gaa',
    ga: 'gaa',
    fat: 'fat',
    fante: 'fat',
    fan: 'fat',
    dag: 'dag',
    dagbani: 'dag',
    dagbanli: 'dag',
    gur: 'gur',
    gurene: 'gur',
    frafra: 'gur',
    kus: 'kus',
    kusaal: 'kus',
  };
  return aliases[String(code || '').toLowerCase()] || String(code || '').toLowerCase();
}

async function googleTranslate(text, source, target) {
  const sourceCode = GOOGLE_CODES.get(source);
  const targetCode = GOOGLE_CODES.get(target);
  if (!sourceCode || !targetCode) {
    throw new Error(`Google Translate does not support ${source} → ${target}`);
  }
  const url = new URL(GOOGLE_URL);
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', sourceCode);
  url.searchParams.set('tl', targetCode);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'KasaTranslator/1.0',
    },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    throw new Error(`Google Translate returned HTTP ${response.status}`);
  }
  const data = await response.json();
  const translated = (data?.[0] ?? [])
    .map((segment) => segment?.[0] ?? '')
    .join('')
    .trim();
  if (!translated) throw new Error('Google Translate returned an empty response');
  return {
    text: translated,
    provider: 'google',
    providerLabel: PROVIDER_LABELS.google,
    detectedSource: data?.[2] || source,
  };
}

async function khayaTranslate(text, source, target) {
  if (!KHAYA_CODES.has(source) || !KHAYA_CODES.has(target)) {
    throw new Error(`Khaya AI does not support ${source} → ${target}`);
  }
  if (source !== 'en' && target !== 'en') {
    throw new Error('Khaya AI translates between English and a Ghanaian language');
  }

  if (KHAYA_MODE === 'official') {
    if (!KHAYA_API_KEY) {
      throw new Error('KHAYA_API_KEY is required when KHAYA_MODE=official');
    }
    const pair = `${source === 'en' ? 'en' : source}-${target === 'en' ? 'en' : target}`;
    const response = await fetch(`${KHAYA_BASE_URL}/v1/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        'Ocp-Apim-Subscription-Key': KHAYA_API_KEY,
      },
      body: JSON.stringify({ in: text, lang: pair }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new Error(`Khaya AI returned HTTP ${response.status}`);
    }
    const data = await response.json();
    const translated =
      typeof data === 'string'
        ? data
        : data?.translatedText ??
          data?.translation ??
          data?.text ??
          data?.output ??
          '';
    if (!translated) throw new Error('Khaya AI returned an empty response');
    return {
      text: String(translated).trim(),
      provider: 'khaya',
      providerLabel: PROVIDER_LABELS.khaya,
      warnings: Array.isArray(data?.warnings) ? data.warnings : undefined,
    };
  }

  const response = await fetch(`${KHAYA_DEMO_URL}/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache',
      'User-Agent': 'KasaTranslator/1.0',
    },
    body: JSON.stringify({
      text,
      source_language: source,
      target_language: target,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Khaya AI returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`,
    );
  }
  const data = await response.json();
  if (!data?.text) throw new Error('Khaya AI returned an empty response');
  return {
    text: String(data.text).trim(),
    provider: 'khaya',
    providerLabel: PROVIDER_LABELS.khaya,
    warnings: Array.isArray(data.warnings) ? data.warnings : undefined,
  };
}

async function aiTranslate(text, source, target) {
  if (!AI_ENABLED) throw new Error('The AI bridge is not configured');
  const sourceLanguage = getLanguage(source);
  const targetLanguage = getLanguage(target);
  if (!sourceLanguage || !targetLanguage) throw new Error('Unknown language');

  const prompt = [
    'You are a careful translator for Ghanaian languages.',
    `Translate the following ${sourceLanguage.name} text into ${targetLanguage.name} (${targetLanguage.iso || targetLanguage.code}).`,
    targetLanguage.alt ? `It is also known as: ${targetLanguage.alt}.` : '',
    targetLanguage.description ? `Context: ${targetLanguage.description}` : '',
    'Preserve meaning, register, names and numbers.',
    'Use natural spelling and orthography for the target language.',
    'If a term has no clear equivalent, keep it in English in parentheses.',
    'Return only the translation, with no explanation, notes or quotation marks.',
    '',
    'Source text:',
    text,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await fetch(`${AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(AI_API_KEY ? { Authorization: `Bearer ${AI_API_KEY}` } : {}),
    },
    body: JSON.stringify({
      model: AI_MODEL,
      temperature: 0.15,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    throw new Error(`AI bridge returned HTTP ${response.status}`);
  }
  const data = await response.json();
  const translated = data?.choices?.[0]?.message?.content?.trim();
  if (!translated) throw new Error('The AI bridge returned an empty response');
  return {
    text: translated.replace(/^["“]|["”]$/g, '').trim(),
    provider: 'ai',
    providerLabel: PROVIDER_LABELS.ai,
  };
}

async function translateDirection(text, source, target) {
  const errors = [];
  const attemptOrder = [];

  if (source === 'en' || target === 'en') {
    const ghanaian = source === 'en' ? target : source;
    const googleAvailable =
      GOOGLE_CODES.has(source) && GOOGLE_CODES.has(target);
    const khayaAvailable = KHAYA_CODES.has(source) && KHAYA_CODES.has(target);

    if (googleAvailable && khayaAvailable) {
      // Google has the larger corpus for Twi, Ewe and Ga. Khaya is the
      // specialist engine for Fante, Dagbani, Gurene and Kusaal.
      const googleFirst = ghanaian === 'twi' || ghanaian === 'ewe' || ghanaian === 'gaa';
      attemptOrder.push(...(googleFirst ? ['google', 'khaya'] : ['khaya', 'google']));
    } else if (googleAvailable) {
      attemptOrder.push('google');
    } else if (khayaAvailable) {
      attemptOrder.push('khaya');
    }
  }

  const uniqueOrder = [...new Set(attemptOrder)];
  for (const engine of uniqueOrder) {
    try {
      if (engine === 'google') {
        return await googleTranslate(text, source, target);
      }
      if (engine === 'khaya') {
        return await khayaTranslate(text, source, target);
      }
    } catch (error) {
      errors.push({ engine, message: error.message });
      console.warn(`[engine] ${engine} failed for ${source}→${target}: ${error.message}`);
    }
  }

  return { error: errors };
}

async function translateText(text, source, target) {
  if (source === target) {
    return {
      text,
      provider: 'direct',
      providerLabel: 'Same language',
      via: null,
      warnings: [],
    };
  }

  const cacheKey = `${source}|${target}|${text}`;
  const cached = cacheGet(translationCache, cacheKey);
  if (cached) {
    return { ...cached.value, cached: true };
  }

  const bothGhanaian = source !== 'en' && target !== 'en';
  let result;

  if (bothGhanaian) {
    if (!LIVE_SET.has(source) || !LIVE_SET.has(target)) {
      if (AI_ENABLED) {
        result = await aiTranslate(text, source, target);
      } else {
        throw unsupportedPairError(source, target);
      }
    } else {
      // There is no direct Ghanaian-to-Ghanaian route today. English is the
      // shared bridge used by both providers, so a two-step pivot is honest
      // about what is happening and often produces the best result.
      const first = await translateDirection(text, source, 'en');
      if (first.error) {
        throw new UpstreamError(
          `Could not translate ${languageLabel(source)} into English`,
          first.error,
        );
      }
      const second = await translateDirection(first.text, 'en', target);
      if (second.error) {
        throw new UpstreamError(
          `Could not translate the English bridge into ${languageLabel(target)}`,
          second.error,
        );
      }
      result = {
        text: second.text,
        provider: 'pivot',
        providerLabel: `${first.providerLabel} → ${second.providerLabel}`,
        via: 'English',
        warnings: [...(first.warnings || []), ...(second.warnings || [])],
      };
    }
  } else {
    const ghanaian = source === 'en' ? target : source;
    if (!LIVE_SET.has(ghanaian)) {
      if (AI_ENABLED) {
        result = await aiTranslate(text, source, target);
      } else {
        throw unsupportedPairError(source, target);
      }
    } else {
      const direct = await translateDirection(text, source, target);
      if (direct.error) {
        if (AI_ENABLED) {
          result = await aiTranslate(text, source, target);
        } else {
          throw new UpstreamError(
            `Translation from ${languageLabel(source)} to ${languageLabel(target)} is temporarily unavailable`,
            direct.error,
          );
        }
      } else {
        result = direct;
      }
    }
  }

  const payload = {
    ...result,
    warnings: result.warnings || [],
  };
  cacheSet(translationCache, cacheKey, { value: payload }, 6 * 60 * 60 * 1000, 500);
  return payload;
}

class UpstreamError extends Error {
  constructor(message, attempts = []) {
    super(message);
    this.name = 'UpstreamError';
    this.attempts = attempts;
    this.status = 502;
  }
}

function unsupportedPairError(source, target) {
  const error = new Error(
    `${languageLabel(target)} is in Kasa's language atlas, but a machine-translation model is not connected yet.`,
  );
  error.status = 422;
  error.code = 'LANGUAGE_NOT_LIVE';
  error.details = {
    source: { code: source, name: languageLabel(source) },
    target: { code: target, name: languageLabel(target) },
    liveLanguages: LIVE_CODES.filter((code) => code !== 'en').map((code) => ({
      code,
      name: languageLabel(code),
    })),
    suggestion:
      'Choose a language marked Live, or configure KHAYA_API_KEY or the AI bridge to extend coverage.',
  };
  return error;
}

function formatApiError(error) {
  return {
    status: error.status || 500,
    code: error.code || 'INTERNAL_ERROR',
    message:
      error.status && error.status < 500
        ? error.message
        : 'Something went wrong while reaching the translation engine. Please try again.',
    details: error.details || {},
  };
}

async function handleTranslate(req, res) {
  if (!checkRateLimit(req, 50)) {
    return apiError(
      res,
      429,
      'RATE_LIMITED',
      'Too many translation requests. Take a breath and try again in a minute.',
    );
  }

  const body = await readJsonBody(req);
  const text = String(body.text ?? '').trim();
  const source = normalizeLanguage(body.source ?? 'en');
  const target = normalizeLanguage(body.target ?? 'twi');

  if (!text) {
    return apiError(res, 400, 'EMPTY_TEXT', 'Type something to translate.');
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return apiError(
      res,
      400,
      'TEXT_TOO_LONG',
      `Keep each translation under ${MAX_TEXT_LENGTH} characters.`,
    );
  }
  if (!getLanguage(source) || !getLanguage(target)) {
    return apiError(res, 400, 'UNKNOWN_LANGUAGE', 'Choose a language from the atlas.');
  }
  if (source === target) {
    return apiError(
      res,
      400,
      'SAME_LANGUAGE',
      'Choose two different languages for a translation.',
    );
  }

  const started = performance.now();
  const result = await translateText(text, source, target);
  const elapsed = Math.round(performance.now() - started);

  json(res, 200, {
    translation: result.text,
    source: { code: source, name: languageLabel(source) },
    target: { code: target, name: languageLabel(target) },
    provider: result.provider,
    providerLabel: result.providerLabel,
    via: result.via || null,
    cached: Boolean(result.cached),
    latencyMs: elapsed,
    warnings: result.warnings || [],
    coverage: KHAYA_MODE === 'demo' && result.provider.includes('khaya') ? 'demo' : 'standard',
  });
}

async function handleTts(req, res) {
  if (!checkRateLimit(req, 40)) {
    return apiError(res, 429, 'RATE_LIMITED', 'Too many voice requests. Try again shortly.');
  }
  const body = await readJsonBody(req, 16 * 1024);
  const text = String(body.text ?? '').trim();
  const language = normalizeLanguage(body.language ?? 'en');

  if (!text) return apiError(res, 400, 'EMPTY_TEXT', 'There is no text to speak.');
  if (text.length > MAX_TTS_LENGTH) {
    return apiError(
      res,
      400,
      'TEXT_TOO_LONG',
      `Keep spoken text under ${MAX_TTS_LENGTH} characters.`,
    );
  }
  if (!KHAYA_CODES.has(language)) {
    return apiError(
      res,
      422,
      'VOICE_NOT_AVAILABLE',
      'A recorded voice is not available for this language yet.',
    );
  }

  const cacheKey = `${language}|${text}`;
  const cached = cacheGet(ttsCache, cacheKey);
  if (cached) {
    res.writeHead(200, {
      'Content-Type': cached.type,
      'Content-Length': cached.value.length,
      'Cache-Control': 'public, max-age=86400',
      'X-Kasa-Cache': 'hit',
    });
    return res.end(cached.value);
  }

  try {
    const response = await fetch(`${KHAYA_DEMO_URL}/tts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'User-Agent': 'KasaTranslator/1.0',
      },
      body: JSON.stringify({ text, language }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      throw new Error(`Khaya TTS returned HTTP ${response.status}`);
    }
    const type = response.headers.get('content-type') || 'audio/wav';
    const audio = Buffer.from(await response.arrayBuffer());
    if (!audio.length || type.includes('text/html')) {
      throw new Error('Khaya TTS returned an invalid audio response');
    }
    cacheSet(ttsCache, cacheKey, { value: audio, type }, 24 * 60 * 60 * 1000, 30);
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': audio.length,
      'Cache-Control': 'public, max-age=86400',
      'X-Kasa-Cache': 'miss',
    });
    res.end(audio);
  } catch (error) {
    console.warn(`[tts] ${error.message}`);
    apiError(
      res,
      502,
      'VOICE_UNAVAILABLE',
      'The recorded voice is unavailable right now. You can still use your device voice.',
    );
  }
}

async function handleFeedback(req, res) {
  if (!checkRateLimit(req, 30)) {
    return apiError(res, 429, 'RATE_LIMITED', 'Too many feedback submissions. Try again soon.');
  }
  const body = await readJsonBody(req, 16 * 1024);
  const type = String(body.type || 'translation-feedback');
  const rating = body.rating === 'down' ? 'down' : body.rating === 'up' ? 'up' : null;
  const languageCode = normalizeLanguage(body.language || '');
  const record = {
    type,
    rating,
    language: languageCode || null,
    languageName: languageCode ? languageLabel(languageCode) : null,
    message: String(body.message || '').slice(0, 1000),
    translation: String(body.translation || '').slice(0, 1000),
    createdAt: new Date().toISOString(),
  };

  try {
    await mkdir(DATA_DIR, { recursive: true });
    await appendFile(
      path.join(DATA_DIR, 'feedback.jsonl'),
      `${JSON.stringify(record)}\n`,
      'utf8',
    );
  } catch (error) {
    console.warn(`[feedback] ${error.message}`);
  }

  json(res, 200, { ok: true, message: 'Thank you — feedback saved.' });
}

async function handleConfig(req, res) {
  json(res, 200, {
    liveCodes: LIVE_CODES,
    ghanaianLiveCount: LIVE_CODES.filter((code) => code !== 'en').length,
    directoryCount: LANGUAGES.length,
    khaya: {
      mode: KHAYA_MODE,
      demo: KHAYA_MODE === 'demo',
      available: KHAYA_MODE === 'demo' || Boolean(KHAYA_API_KEY),
    },
    google: {
      available: true,
      codes: ['twi', 'ewe', 'gaa'],
    },
    ai: {
      enabled: AI_ENABLED,
      model: AI_ENABLED ? AI_MODEL : null,
    },
    tts: {
      available: true,
      codes: [...KHAYA_CODES],
    },
    phrasebookLanguages: ['twi', 'fat', 'ewe', 'gaa', 'dag', 'gur', 'kus'],
    version: '1.0.0',
  });
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname === '/api/config' && req.method === 'GET') {
      return await handleConfig(req, res);
    }
    if (pathname === '/api/translate' && req.method === 'POST') {
      return await handleTranslate(req, res);
    }
    if (pathname === '/api/tts' && req.method === 'POST') {
      return await handleTts(req, res);
    }
    if (pathname === '/api/feedback' && req.method === 'POST') {
      return await handleFeedback(req, res);
    }
    if (pathname === '/api/health' && req.method === 'GET') {
      return json(res, 200, {
        ok: true,
        uptime: Math.round(process.uptime()),
        time: new Date().toISOString(),
      });
    }
    if (pathname.startsWith('/api/')) {
      return apiError(res, 404, 'NOT_FOUND', 'Unknown API route.');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return apiError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
    }
    return await serveStatic(pathname, req, res);
  } catch (error) {
    console.error(`[request] ${req.method} ${pathname}: ${error.stack || error.message}`);
    if (error.status && error.code) {
      return apiError(
        res,
        error.status,
        error.code,
        error.message,
        error.details || {},
      );
    }
    const formatted = formatApiError(error);
    return apiError(res, formatted.status, formatted.code, formatted.message, formatted.details);
  }
});

async function serveStatic(pathname, req, res) {
  let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.resolve(PUBLIC_DIR, relative);

  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    return apiError(res, 403, 'FORBIDDEN', 'Forbidden.');
  }

  try {
    const info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
  } catch {
    // A missing asset with no extension can safely fall back to the app shell.
    if (!path.extname(relative)) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    } else {
      return apiError(res, 404, 'NOT_FOUND', 'File not found.');
    }
  }

  try {
    const data = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    const type = MIME_TYPES.get(extension) || 'application/octet-stream';
    const dynamicAsset = ['.html', '.css', '.js', '.mjs', '.json'].includes(
      extension,
    );
    const cacheControl = dynamicAsset
      ? 'no-store'
      : 'public, max-age=86400';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': cacheControl,
    });
    if (req.method === 'HEAD') return res.end();
    res.end(data);
  } catch {
    return apiError(res, 404, 'NOT_FOUND', 'File not found.');
  }
}

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  Kasa — Ghanaian language translator');
  console.log(`  Local:   http://${HOST}:${PORT}`);
  console.log(`  Engine:  ${KHAYA_MODE === 'demo' ? 'Khaya public preview' : 'Khaya API'}`);
  if (AI_ENABLED) console.log(`  AI:      ${AI_MODEL} (all languages)`);
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\nClosing Kasa…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 4000).unref();
  });
}
