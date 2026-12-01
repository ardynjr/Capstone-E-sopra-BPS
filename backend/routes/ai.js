const express = require('express');
const { SOPDocument, SOPAiIndex, AIChatSession, AIChatMessage } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getAIConfig, generateChatCompletion } = require('../services/aiService');
const { ensureIndexedSOP, findRelevantSOPs } = require('../services/sopIndexer');
const { APP_OPERATIONAL_GUIDE } = require('../services/appKnowledge');

const router = express.Router();

let aiTableSynced = false;
async function ensureAiTableOnce() {
  if (aiTableSynced) return;
  await SOPAiIndex.sync({ alter: false });
  await AIChatSession.sync({ alter: false });
  await AIChatMessage.sync({ alter: false });
  aiTableSynced = true;
}

function buildSessionTitle(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Percakapan Baru';
  return clean.length > 70 ? `${clean.slice(0, 67)}...` : clean;
}

// GET /api/ai/status — cek konfigurasi & status indeks AI (tanpa membocorkan API key)
router.get('/status', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const config = getAIConfig();
    const [totalSops, indexedCount] = await Promise.all([
      SOPDocument.count(),
      SOPAiIndex.count(),
    ]);

    return res.json({
      configured: config.configured,
      provider: config.provider,
      model: config.model,
      embeddingEnabled: Boolean(config.embeddingModel),
      totalSops,
      indexedCount,
    });
  } catch (err) {
    console.error('❌ AI status error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/ai/sessions — daftar riwayat sesi chat milik user yang sedang login
router.get('/sessions', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const sessions = await AIChatSession.findAll({
      where: { user_id: req.user.id },
      order: [['last_message_at', 'DESC'], ['updated_at', 'DESC']],
      limit: 50,
    });
    return res.json(sessions);
  } catch (err) {
    console.error('❌ List AI sessions error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/ai/sessions/:sessionId — ambil detail sesi beserta semua pesan
router.get('/sessions/:sessionId', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const session = await AIChatSession.findOne({
      where: { id: req.params.sessionId, user_id: req.user.id },
    });
    if (!session) {
      return res.status(404).json({ detail: 'Sesi percakapan tidak ditemukan.' });
    }

    const messages = await AIChatMessage.findAll({
      where: { session_id: session.id },
      order: [['created_at', 'ASC']],
    });

    return res.json({ session, messages });
  } catch (err) {
    console.error('❌ Get AI session error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// PATCH /api/ai/sessions/:sessionId — ubah judul sesi chat
router.patch('/sessions/:sessionId', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const session = await AIChatSession.findOne({
      where: { id: req.params.sessionId, user_id: req.user.id },
    });
    if (!session) {
      return res.status(404).json({ detail: 'Sesi percakapan tidak ditemukan.' });
    }

    const nextTitle = buildSessionTitle(req.body?.title);
    await session.update({ title: nextTitle });
    return res.json(session);
  } catch (err) {
    console.error('❌ Rename AI session error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// DELETE /api/ai/sessions/:sessionId — hapus sesi beserta pesannya
router.delete('/sessions/:sessionId', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const session = await AIChatSession.findOne({
      where: { id: req.params.sessionId, user_id: req.user.id },
    });
    if (!session) {
      return res.status(404).json({ detail: 'Sesi percakapan tidak ditemukan.' });
    }

    await AIChatMessage.destroy({ where: { session_id: session.id } });
    await session.destroy();
    return res.json({ message: 'Sesi percakapan berhasil dihapus.' });
  } catch (err) {
    console.error('❌ Delete AI session error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/ai/chat — tanya jawab SOP, pencarian isi dokumen, & simpan ke sesi DB
router.post('/chat', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const { message, history = [], sopId = null, model = null, sessionId = null } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ detail: 'Pertanyaan atau kata kunci pencarian tidak boleh kosong.' });
    }

    let activeSession = null;
    if (sessionId) {
      activeSession = await AIChatSession.findOne({
        where: { id: sessionId, user_id: req.user.id },
      });
      if (!activeSession) {
        return res.status(404).json({ detail: 'Sesi percakapan tidak ditemukan.' });
      }
    }

    const effectiveSopId = sopId || activeSession?.focused_sop_id || null;
    const userQuestion = String(message).trim();
    const allSops = await SOPDocument.findAll({
      order: [['updated_at', 'DESC']],
    });

    let relevantItems = [];
    if (effectiveSopId) {
      const target = allSops.find((s) => s.id === effectiveSopId);
      if (target) {
        const idx = await ensureIndexedSOP(target);
        relevantItems = [{
          sop: target,
          indexRecord: idx,
          score: 1,
          snippet: (idx.extracted_text || '').slice(0, 360),
        }];
      }
    }

    if (relevantItems.length === 0) {
      relevantItems = await findRelevantSOPs(userQuestion, allSops, 5);
    }

    // Siapkan ringkasan daftar seluruh judul SOP (compact) agar AI tahu gambaran total dokumen
    const sopCatalog = allSops
      .slice(0, 60)
      .map((s) => `- [${s.code}] ${s.title} (${s.department}, status: ${s.status}/${s.approval_status})`)
      .join('\n');

    // Siapkan konteks detail dari top-5 SOP paling relevan (dibatasi panjangnya agar hemat token)
    const relevantContext = relevantItems
      .map(({ sop, indexRecord }, i) => {
        const text = (indexRecord.extracted_text || '').slice(0, 4500);
        return `=== DOKUMEN #${i + 1}: [${sop.code}] ${sop.title} ===\n${text}`;
      })
      .join('\n\n');

    const userRole = req.user?.role || 'staf';
    const userName = req.user?.full_name || req.user?.email || 'Pengguna';

    const systemPrompt = `
Anda adalah Asisten AI resmi untuk aplikasi web E-SOPRA (Sistem Manajemen SOP BPS Kota Surabaya).
Pengguna yang sedang bertanya bernama "${userName}" dengan role "${userRole}".

ATURAN MENJAWAB:
1. Jawab dalam Bahasa Indonesia yang jelas, rapi, terstruktur (gunakan poin/daftar bila perlu), dan profesional.
2. Untuk pertanyaan tentang isi dokumen SOP atau pencarian dokumen ("cari dokumen yang isinya seperti..."):
   - Gunakan HANYA informasi dari KONTEN DOKUMEN SOP RELEVAN dan KATALOG SOP di bawah ini.
   - Selalu sebutkan **Kode SOP** dan **Judul SOP** yang menjadi rujukan agar pengguna bisa langsung membukanya.
   - Jika tidak ada dokumen yang benar-benar cocok di data, katakan secara jujur bahwa dokumen yang sesuai belum ditemukan di database saat ini (jangan mengarang isi SOP).
3. Untuk pertanyaan tentang cara menggunakan website / langkah operasional E-SOPRA:
   - Jawab berdasarkan PANDUAN OPERASIONAL WEB E-SOPRA di bawah ini, disesuaikan dengan role pengguna ("${userRole}").

${APP_OPERATIONAL_GUIDE}

KATALOG SOP TERDAFTAR (Total: ${allSops.length} dokumen):
${sopCatalog || '(Belum ada dokumen SOP di database)'}

KONTEN DOKUMEN SOP PALING RELEVAN:
${relevantContext || '(Tidak ada konten dokumen SOP)'}
`.trim();

    let safeHistory = [];
    if (activeSession) {
      const dbHistory = await AIChatMessage.findAll({
        where: { session_id: activeSession.id },
        order: [['created_at', 'DESC']],
        limit: 6,
      });
      safeHistory = dbHistory
        .reverse()
        .map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: String(h.content).slice(0, 2000) }));
    } else if (Array.isArray(history)) {
      safeHistory = history
        .slice(-6)
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && h.content)
        .map((h) => ({ role: h.role, content: String(h.content).slice(0, 2000) }));
    }

    const aiResult = await generateChatCompletion({
      systemPrompt,
      messages: [...safeHistory, { role: 'user', content: userQuestion }],
      modelOverride: model,
      temperature: 0.25,
    });

    const sources = relevantItems.map(({ sop, score, snippet }) => ({
      id: sop.id,
      code: sop.code,
      title: sop.title,
      department: sop.department,
      status: sop.status,
      approval_status: sop.approval_status,
      is_manual: Boolean(sop.is_manual),
      has_pdf: Boolean(sop.file_url),
      score,
      snippet,
    }));

    // Simpan sesi & pesan ke database setelah AI berhasil menjawab
    const now = new Date();
    if (!activeSession) {
      activeSession = await AIChatSession.create({
        user_id: req.user.id,
        title: buildSessionTitle(userQuestion),
        focused_sop_id: effectiveSopId,
        last_message_at: now,
      });
    } else {
      const updates = { last_message_at: now };
      if (!activeSession.title || activeSession.title === 'Percakapan Baru') {
        updates.title = buildSessionTitle(userQuestion);
      }
      await activeSession.update(updates);
    }

    const savedUserMsg = await AIChatMessage.create({
      session_id: activeSession.id,
      role: 'user',
      content: userQuestion,
    });

    const savedAiMsg = await AIChatMessage.create({
      session_id: activeSession.id,
      role: 'assistant',
      content: aiResult.text,
      sources,
      provider: aiResult.provider,
      model: aiResult.model,
    });

    return res.json({
      sessionId: activeSession.id,
      sessionTitle: activeSession.title,
      userMessageId: savedUserMsg.id,
      assistantMessageId: savedAiMsg.id,
      answer: aiResult.text,
      sources,
      provider: aiResult.provider,
      model: aiResult.model,
    });
  } catch (err) {
    console.error('❌ AI chat error:', err);
    const statusCode = err.code === 'AI_NOT_CONFIGURED' ? 503 : 500;
    return res.status(statusCode).json({ detail: err.message });
  }
});

// POST /api/ai/summarize/:id — ringkas satu dokumen SOP (dengan cache di database)
router.post('/summarize/:id', requireAuth, async (req, res) => {
  try {
    await ensureAiTableOnce();
    const { force = false, model = null } = req.body || {};
    const sop = await SOPDocument.findByPk(req.params.id);
    if (!sop) {
      return res.status(404).json({ detail: 'Dokumen SOP tidak ditemukan.' });
    }

    const indexRecord = await ensureIndexedSOP(sop, { force: Boolean(force) });

    if (indexRecord.summary && !force && !model) {
      const cfg = getAIConfig();
      return res.json({
        sopId: sop.id,
        code: sop.code,
        title: sop.title,
        department: sop.department,
        summary: indexRecord.summary,
        cached: true,
        provider: cfg.provider,
        model: cfg.model,
      });
    }

    const fullText = (indexRecord.extracted_text || '').slice(0, 14000);
    if (!fullText.trim()) {
      return res.status(400).json({ detail: 'Dokumen SOP tidak memiliki konten teks yang dapat diringkas.' });
    }

    const systemPrompt = `
Anda adalah asisten analis SOP BPS Kota Surabaya.
Tugas Anda adalah membuat ringkasan dokumen SOP secara padat, akurat, dan mudah dipahami pegawai tanpa mengarang informasi di luar teks dokumen.
Gunakan format Markdown yang rapi dengan bagian:
1. **Ringkasan Singkat** (2-3 kalimat inti SOP)
2. **Tujuan & Ruang Lingkup**
3. **Pelaksana & Persyaratan/Peralatan Utama** (jika tercantum)
4. **Alur / Langkah Operasional Utama** (poin berurutan)
5. **Dasar Hukum & Peringatan Penting** (jika tercantum)
`.trim();

    const aiResult = await generateChatCompletion({
      systemPrompt,
      messages: [
        {
          role: 'user',
          content: `Tolong ringkaskan dokumen SOP berikut:\n\n${fullText}`,
        },
      ],
      modelOverride: model,
      temperature: 0.2,
    });

    await indexRecord.update({ summary: aiResult.text });

    return res.json({
      sopId: sop.id,
      code: sop.code,
      title: sop.title,
      department: sop.department,
      summary: aiResult.text,
      cached: false,
      provider: aiResult.provider,
      model: aiResult.model,
    });
  } catch (err) {
    console.error('❌ AI summarize error:', err);
    const statusCode = err.code === 'AI_NOT_CONFIGURED' ? 503 : 500;
    return res.status(statusCode).json({ detail: err.message });
  }
});

// POST /api/ai/reindex — bangun ulang indeks teks & embedding semua SOP (Admin / Kepala Bagian)
router.post('/reindex', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    await ensureAiTableOnce();
    const sops = await SOPDocument.findAll({ order: [['updated_at', 'DESC']] });
    let indexed = 0;
    let withEmbeddings = 0;

    for (const sop of sops) {
      const record = await ensureIndexedSOP(sop, { force: true, withEmbedding: true });
      indexed++;
      if (Array.isArray(record.embedding) && record.embedding.length > 0) {
        withEmbeddings++;
      }
    }

    return res.json({
      message: `Berhasil mengindeks ${indexed} dokumen SOP.`,
      total: sops.length,
      indexed,
      withEmbeddings,
    });
  } catch (err) {
    console.error('❌ AI reindex error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

module.exports = router;
