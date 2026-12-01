/**
 * AI Provider Adapter (Multi-Provider)
 * Mendukung:
 * 1. Google Gemini API langsung (AI_PROVIDER=gemini) — cocok untuk Free Tier Google AI Studio
 * 2. OpenAI-Compatible API (AI_PROVIDER=openai-compatible) — cocok untuk 9Router, OpenRouter,
 *    Groq, DeepSeek, OpenAI resmi, maupun Ollama lokal.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

function readFreshAIEnv() {
  const merged = {};
  const candidates = [
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '..', '..', '.env'),
  ];
  for (const envPath of candidates) {
    try {
      if (fs.existsSync(envPath)) {
        Object.assign(merged, dotenv.parse(fs.readFileSync(envPath, 'utf8')));
      }
    } catch {
      // Abaikan jika file .env tidak terbaca
    }
  }
  return merged;
}

function getAIConfig() {
  const fileEnv = readFreshAIEnv();
  const pick = (key) => (fileEnv[key] !== undefined ? fileEnv[key] : process.env[key]) || '';

  const apiKey = (pick('AI_API_KEY') || pick('GEMINI_API_KEY')).trim();
  const baseUrl = pick('AI_BASE_URL').trim().replace(/\/+$/, '');
  const rawProvider = pick('AI_PROVIDER').trim().toLowerCase();

  // Auto-detect provider jika AI_PROVIDER tidak diset eksplisit
  let provider = rawProvider;
  if (!provider) {
    provider = baseUrl ? 'openai-compatible' : 'gemini';
  }

  const defaultModel = provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini';
  let model = (pick('AI_MODEL') || defaultModel).trim();
  if (provider === 'gemini') {
    model = model.replace(/^gemini\//i, '').replace(/^models\//, '');
  }

  const effectiveBaseUrl =
    provider === 'gemini'
      ? (baseUrl.includes('googleapis.com')
          ? baseUrl
          : 'https://generativelanguage.googleapis.com/v1beta')
      : (baseUrl || 'https://api.openai.com/v1');

  const embeddingModel = (
    pick('AI_EMBEDDING_MODEL') ||
    (provider === 'gemini' ? 'gemini-embedding-001' : '')
  ).trim();

  return {
    configured: Boolean(apiKey),
    provider,
    apiKey,
    baseUrl: effectiveBaseUrl,
    model,
    embeddingModel,
  };
}

function buildFriendlyAIError(status, rawMessage, provider) {
  const msg = String(rawMessage || '');
  if (status === 401 || status === 403) {
    return new Error(`API Key AI tidak valid atau tidak memiliki izin (${provider}). Periksa konfigurasi AI_API_KEY di .env server.`);
  }
  if (status === 429) {
    return new Error('Kuota atau batas kecepatan (rate limit) API AI sedang penuh. Silakan tunggu beberapa saat lalu coba lagi.');
  }
  if (status === 404) {
    return new Error(`Model atau endpoint AI tidak ditemukan (${msg || '404'}). Periksa AI_MODEL dan AI_BASE_URL di .env.`);
  }
  return new Error(`Permintaan ke layanan AI gagal (${status}): ${msg || 'Unknown error'}`);
}

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Model AI terlalu lama merespons (timeout). Coba gunakan model yang lebih cepat seperti gemini-3.5-flash-lite.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function parseOpenAICompatResponse(rawText, fallbackModel) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return { text: '', model: fallbackModel, error: null };

  // JSON normal (non-stream)
  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(trimmed);
      if (data?.error) {
        return { text: '', model: fallbackModel, error: data.error.message || JSON.stringify(data.error) };
      }
      return {
        text: (data?.choices?.[0]?.message?.content || '').trim(),
        model: data?.model || fallbackModel,
        error: null,
      };
    } catch {
      // Lanjut ke parser SSE jika bukan JSON tunggal
    }
  }

  // Fallback jika proxy tetap mengembalikan SSE (data: {...})
  let assembled = '';
  let detectedModel = fallbackModel;
  let streamError = null;
  for (const line of trimmed.split(/\r?\n/)) {
    const cleanLine = line.trim();
    if (!cleanLine.startsWith('data:')) continue;
    const payload = cleanLine.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const chunk = JSON.parse(payload);
      if (chunk?.error) {
        streamError = chunk.error.message || JSON.stringify(chunk.error);
      }
      if (chunk?.model) detectedModel = chunk.model;
      const deltaText = chunk?.choices?.[0]?.delta?.content ?? chunk?.choices?.[0]?.message?.content;
      if (typeof deltaText === 'string') {
        assembled += deltaText;
      }
    } catch {
      // Abaikan chunk yang tidak lengkap
    }
  }

  return { text: assembled.trim(), model: detectedModel, error: streamError };
}

/**
 * Memanggil LLM untuk chat completion
 * @param {Object} params
 * @param {string} params.systemPrompt
 * @param {Array<{role: 'user'|'assistant', content: string}>} params.messages
 * @param {string} [params.modelOverride]
 * @param {number} [params.temperature]
 */
async function generateChatCompletion({ systemPrompt, messages, modelOverride, temperature = 0.3 }) {
  const config = getAIConfig();
  if (!config.configured) {
    const err = new Error('AI_API_KEY belum dikonfigurasi di server (.env).');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const activeModel = (modelOverride && modelOverride.trim()) || config.model;

  if (config.provider === 'gemini') {
    const cleanModel = activeModel.replace(/^models\//, '');
    const url = `${config.baseUrl}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));

    const body = {
      systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
      contents,
      generationConfig: {
        temperature,
        maxOutputTokens: 2048,
      },
    };

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw buildFriendlyAIError(res.status, data?.error?.message || res.statusText, 'gemini');
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    if (!text) {
      throw new Error('AI mengembalikan respons kosong. Silakan coba ubah pertanyaan Anda.');
    }

    return { text, provider: config.provider, model: cleanModel };
  }

  // Mode openai-compatible (9Router, OpenRouter, Groq, OpenAI, DeepSeek, Ollama, dll.)
  const endpoint = config.baseUrl.endsWith('/chat/completions')
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  const openAIMessages = [];
  if (systemPrompt) {
    openAIMessages.push({ role: 'system', content: systemPrompt });
  }
  for (const m of messages) {
    openAIMessages.push({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || ''),
    });
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (config.baseUrl.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = process.env.FRONTEND_URL || 'http://localhost:5173';
    headers['X-Title'] = 'E-SOPRA BPS Kota Surabaya';
  }

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: activeModel,
      stream: false,
      messages: openAIMessages,
      temperature,
      max_tokens: 2048,
    }),
  });

  const rawText = await res.text();
  const parsed = parseOpenAICompatResponse(rawText, activeModel);
  if (!res.ok || parsed.error) {
    throw buildFriendlyAIError(
      res.status || 500,
      parsed.error || rawText.slice(0, 300) || res.statusText,
      'openai-compatible'
    );
  }

  if (!parsed.text) {
    throw new Error('AI mengembalikan respons kosong. Silakan coba kembali.');
  }

  return { text: parsed.text, provider: config.provider, model: parsed.model };
}

/**
 * Menghasilkan vektor embedding (opsional; mengembalikan null jika provider tidak mendukung)
 * @param {string} text
 * @returns {Promise<{vector: number[], model: string} | null>}
 */
async function generateEmbedding(text) {
  const config = getAIConfig();
  if (!config.configured || !config.embeddingModel) {
    return null;
  }

  const input = String(text || '').slice(0, 8000).trim();
  if (!input) return null;

  try {
    if (config.provider === 'gemini') {
      const cleanModel = config.embeddingModel.replace(/^models\//, '');
      const url = `${config.baseUrl}/models/${encodeURIComponent(cleanModel)}:embedContent?key=${encodeURIComponent(config.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${cleanModel}`,
          content: { parts: [{ text: input }] },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      const values = data?.embedding?.values;
      if (Array.isArray(values) && values.length > 0) {
        return { vector: values, model: cleanModel };
      }
      return null;
    }

    // OpenAI-compatible embeddings endpoint
    const endpoint = config.baseUrl.endsWith('/embeddings')
      ? config.baseUrl
      : `${config.baseUrl}/embeddings`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.embeddingModel,
        input,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const vector = data?.data?.[0]?.embedding;
    if (Array.isArray(vector) && vector.length > 0) {
      return { vector, model: config.embeddingModel };
    }
    return null;
  } catch {
    // Graceful fallback: pencarian tetap berjalan menggunakan keyword/lexical scoring
    return null;
  }
}

module.exports = {
  getAIConfig,
  generateChatCompletion,
  generateEmbedding,
};
