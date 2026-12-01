const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SOPAiIndex } = require('../models');
const { generateEmbedding, getAIConfig } = require('./aiService');

let pdfjsPromise = null;
async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return pdfjsPromise;
}

const STOPWORDS = new Set([
  'yang', 'dan', 'atau', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'dalam',
  'adalah', 'ini', 'itu', 'apa', 'bagaimana', 'siapa', 'kapan', 'dimana', 'mengapa',
  'tentang', 'mengenai', 'cari', 'carikan', 'tolong', 'dokumen', 'sop', 'isi', 'isinya',
  'seperti', 'berikut', 'ada', 'bisa', 'dapat', 'jika', 'kalau', 'atau', 'oleh', 'agar',
  'supaya', 'tersebut', 'secara', 'harus', 'wajib', 'nya', 'saya', 'aku', 'kami', 'kita',
]);

function resolveSOPFilePath(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') return null;
  if (fileUrl.startsWith('data:') || fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return null;
  }
  const backendRoot = path.join(__dirname, '..');
  const candidates = [
    fileUrl,
    path.join(backendRoot, fileUrl),
    path.join(backendRoot, 'uploads', path.basename(fileUrl)),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      return p;
    }
  }
  return null;
}

/**
 * Mengekstrak teks digital dari berkas PDF lokal
 */
async function extractPDFText(fileUrl) {
  const filePath = resolveSOPFilePath(fileUrl);
  if (!filePath) return '';

  try {
    const pdfjs = await getPdfJs();
    const buffer = fs.readFileSync(filePath);
    const data = new Uint8Array(buffer);
    const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
    const maxPages = Math.min(doc.numPages || 0, 40);
    const pageTexts = [];

    for (let i = 1; i <= maxPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = (content.items || [])
        .map((item) => item.str || '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) {
        pageTexts.push(`[Halaman ${i}] ${text}`);
      }
    }

    return pageTexts.join('\n');
  } catch (err) {
    console.warn(`⚠️ Gagal ekstrak teks PDF (${fileUrl}):`, err.message);
    return '';
  }
}

function formatFlowchartSteps(rawSteps) {
  let steps = rawSteps;
  if (typeof steps === 'string') {
    try {
      steps = JSON.parse(steps);
    } catch {
      return steps;
    }
  }
  if (!Array.isArray(steps) || steps.length === 0) return '';

  return steps
    .map((step, idx) => {
      const num = step.step_number || step.no || idx + 1;
      const activity = step.activity || step.kegiatan || step.uraian || step.description || '';
      const actor = step.actor || step.pelaksana || step.role || '';
      const output = step.output || step.keluaran || '';
      const duration = step.duration || step.waktu || '';
      const parts = [`${num}. ${activity}`];
      if (actor) parts.push(`Pelaksana: ${actor}`);
      if (duration) parts.push(`Waktu: ${duration}`);
      if (output) parts.push(`Output: ${output}`);
      return parts.filter(Boolean).join(' | ');
    })
    .join('\n');
}

/**
 * Menggabungkan seluruh metadata terstruktur dari SOPDocument menjadi teks utuh
 */
function buildSOPStructuredText(sop) {
  const fields = [
    ['Kode SOP', sop.code],
    ['Judul SOP', sop.title],
    ['Tim / Bagian', sop.department],
    ['Penanggung Jawab', sop.responsible_person],
    ['Status', `${sop.status || ''} (${sop.approval_status || ''})`],
    ['Tanggal Efektif', sop.effective_date],
    ['Deskripsi', sop.description],
    ['Maksud', sop.maksud],
    ['Tujuan', sop.tujuan],
    ['Dasar Hukum', sop.dasar_hukum],
    ['Kualifikasi Pelaksana', sop.kualifikasi_pelaksana],
    ['Keterkaitan', sop.keterkaitan],
    ['Peralatan / Perlengkapan', sop.peralatan_perlengkapan],
    ['Peringatan', sop.peringatan],
    ['Pencatatan & Pendataan', sop.pencatatan_pendataan],
  ];

  const lines = [];
  for (const [label, value] of fields) {
    if (value && String(value).trim()) {
      lines.push(`${label}: ${String(value).trim()}`);
    }
  }

  const flowchartText = formatFlowchartSteps(sop.flowchart_steps);
  if (flowchartText) {
    lines.push(`Langkah Prosedur / Flowchart:\n${flowchartText}`);
  }

  return lines.join('\n');
}

function computeContentHash(sop) {
  const payload = JSON.stringify({
    code: sop.code,
    title: sop.title,
    description: sop.description,
    department: sop.department,
    responsible_person: sop.responsible_person,
    status: sop.status,
    approval_status: sop.approval_status,
    file_url: sop.file_url,
    version: sop.version,
    is_manual: sop.is_manual,
    dasar_hukum: sop.dasar_hukum,
    kualifikasi_pelaksana: sop.kualifikasi_pelaksana,
    keterkaitan: sop.keterkaitan,
    peralatan_perlengkapan: sop.peralatan_perlengkapan,
    peringatan: sop.peringatan,
    pencatatan_pendataan: sop.pencatatan_pendataan,
    maksud: sop.maksud,
    tujuan: sop.tujuan,
    flowchart_steps: sop.flowchart_steps,
    updated_at: sop.updated_at ? new Date(sop.updated_at).toISOString() : '',
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Memastikan SOP sudah terindeks di tabel sop_ai_indexes
 */
async function ensureIndexedSOP(sop, { force = false, withEmbedding = true } = {}) {
  const hash = computeContentHash(sop);
  const existing = await SOPAiIndex.findOne({ where: { sop_id: sop.id } });

  if (existing && !force && existing.content_hash === hash) {
    // Jika sebelumnya belum punya embedding dan sekarang embedding tersedia, lengkapi bila diminta
    const aiCfg = getAIConfig();
    if (withEmbedding && aiCfg.configured && aiCfg.embeddingModel && !existing.embedding) {
      const emb = await generateEmbedding(existing.extracted_text || '');
      if (emb) {
        await existing.update({
          embedding: emb.vector,
          embedding_model: emb.model,
          last_indexed_at: new Date(),
        });
      }
    }
    return existing;
  }

  const structuredText = buildSOPStructuredText(sop);
  const pdfText = sop.file_url ? await extractPDFText(sop.file_url) : '';

  let combinedText = structuredText;
  if (pdfText) {
    combinedText = `${structuredText}\n\nIsi Dokumen PDF:\n${pdfText}`;
  }
  combinedText = combinedText.trim();

  let embeddingVector = null;
  let embeddingModel = null;
  if (withEmbedding) {
    const emb = await generateEmbedding(combinedText);
    if (emb) {
      embeddingVector = emb.vector;
      embeddingModel = emb.model;
    }
  }

  const payload = {
    sop_id: sop.id,
    content_hash: hash,
    extracted_text: combinedText,
    // Reset summary cache hanya jika isi dokumen berubah
    summary: existing && existing.content_hash === hash ? existing.summary : null,
    embedding: embeddingVector,
    embedding_model: embeddingModel,
    last_indexed_at: new Date(),
  };

  if (existing) {
    await existing.update(payload);
    return existing;
  }
  return SOPAiIndex.create(payload);
}

function tokenizeQuery(query) {
  const rawTokens = String(query || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const meaningful = rawTokens.filter((t) => !STOPWORDS.has(t));
  return meaningful.length > 0 ? Array.from(new Set(meaningful)) : Array.from(new Set(rawTokens));
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function computeLexicalScore(query, tokens, sop, fullText) {
  const titleLower = String(sop.title || '').toLowerCase();
  const codeLower = String(sop.code || '').toLowerCase();
  const deptLower = String(sop.department || '').toLowerCase();
  const textLower = String(fullText || '').toLowerCase();
  const queryLower = String(query || '').toLowerCase().trim();

  let score = 0;
  if (queryLower.length >= 4 && textLower.includes(queryLower)) {
    score += 0.45;
  }

  if (tokens.length === 0) return score;

  let matchedTokens = 0;
  for (const token of tokens) {
    let tokenMatched = false;
    if (codeLower.includes(token)) {
      score += 0.35;
      tokenMatched = true;
    }
    if (titleLower.includes(token)) {
      score += 0.3;
      tokenMatched = true;
    }
    if (deptLower.includes(token)) {
      score += 0.15;
      tokenMatched = true;
    }
    if (textLower.includes(token)) {
      // Hitung frekuensi terbatas agar dokumen panjang tidak mendominasi berlebihan
      const occurrences = Math.min(textLower.split(token).length - 1, 5);
      score += 0.08 * occurrences;
      tokenMatched = true;
    }
    if (tokenMatched) matchedTokens++;
  }

  const coverage = matchedTokens / tokens.length;
  return score * (0.5 + 0.5 * coverage);
}

function buildRelevantSnippet(fullText, tokens, maxLength = 420) {
  const clean = String(fullText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const lower = clean.toLowerCase();
  let bestPos = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1) {
      bestPos = idx;
      break;
    }
  }

  if (bestPos === -1) {
    return clean.slice(0, maxLength) + (clean.length > maxLength ? '...' : '');
  }

  const start = Math.max(0, bestPos - 100);
  const end = Math.min(clean.length, start + maxLength);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < clean.length ? '...' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

/**
 * Mencari top-K SOP paling relevan dengan query (Hybrid: Embedding + Keyword/Lexical)
 */
async function findRelevantSOPs(query, allSops, topK = 5) {
  if (!Array.isArray(allSops) || allSops.length === 0) return [];

  const tokens = tokenizeQuery(query);
  const queryEmbeddingResult = await generateEmbedding(query);
  const queryVector = queryEmbeddingResult ? queryEmbeddingResult.vector : null;

  const indexedPairs = [];
  for (const sop of allSops) {
    const indexRecord = await ensureIndexedSOP(sop, { withEmbedding: Boolean(queryVector) });
    indexedPairs.push({ sop, indexRecord });
  }

  const scored = indexedPairs.map(({ sop, indexRecord }) => {
    const fullText = indexRecord.extracted_text || '';
    const lexicalScore = computeLexicalScore(query, tokens, sop, fullText);
    const semanticScore =
      queryVector && Array.isArray(indexRecord.embedding)
        ? Math.max(0, cosineSimilarity(queryVector, indexRecord.embedding))
        : 0;

    // Jika embedding aktif, gabungkan semantik + leksikal; jika tidak, pakai leksikal penuh
    const totalScore = queryVector && indexRecord.embedding
      ? semanticScore * 0.65 + Math.min(lexicalScore, 1.5) * 0.35
      : lexicalScore;

    return {
      sop,
      indexRecord,
      score: Number(totalScore.toFixed(4)),
      semanticScore: Number(semanticScore.toFixed(4)),
      lexicalScore: Number(lexicalScore.toFixed(4)),
      snippet: buildRelevantSnippet(fullText, tokens, 360),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Ambil dokumen yang skornya > 0, atau jika semuanya 0 (misal pertanyaan umum), ambil 3 terbaru
  const positiveMatches = scored.filter((item) => item.score > 0.05);
  if (positiveMatches.length > 0) {
    return positiveMatches.slice(0, topK);
  }
  return scored.slice(0, Math.min(3, scored.length));
}

module.exports = {
  extractPDFText,
  buildSOPStructuredText,
  ensureIndexedSOP,
  findRelevantSOPs,
};
