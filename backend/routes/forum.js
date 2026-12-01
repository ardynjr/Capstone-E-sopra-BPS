const express = require('express');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const {
  User,
  SOPDocument,
  ForumChannel,
  ForumMessage,
  ForumAttachment,
  ForumReadState,
} = require('../models');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB per lampiran
const ALLOWED_MIME_PREFIXES = ['image/'];
const ALLOWED_MIME_EXACT = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
});

const SENDER_ATTRIBUTES = [
  'id',
  'full_name',
  'email',
  'role',
  'department',
  'phone',
  'avatar_url',
  'is_active',
  'join_date',
  'last_login',
];

const SOP_ATTRIBUTES = [
  'id',
  'code',
  'title',
  'department',
  'status',
  'approval_status',
  'version',
  'is_manual',
  'file_url',
];

const DEFAULT_TEAM_CHANNELS = [
  { name: 'Distribusi', description: 'Diskusi tim dan koordinasi SOP bagian Distribusi' },
  { name: 'ZI', description: 'Diskusi tim Zona Integritas (ZI)' },
  { name: 'PSS', description: 'Diskusi tim Pembinaan Statistik Sektoral (PSS)' },
  { name: 'POTIK', description: 'Diskusi tim Pengolahan & TI / POTIK' },
  { name: 'Produksi', description: 'Diskusi tim dan SOP bagian Produksi' },
  { name: 'Sosial', description: 'Diskusi tim dan SOP bagian Sosial' },
  { name: 'TU', description: 'Diskusi tim Tata Usaha (TU)' },
  { name: 'Neraca', description: 'Diskusi tim Neraca Wilayah & Analisis Statistik' },
  { name: 'Humas', description: 'Diskusi tim Hubungan Masyarakat (Humas)' },
  { name: 'IPDS', description: 'Diskusi tim Integrasi Pengolahan & Diseminasi Statistik (IPDS)' },
  { name: 'Umum', description: 'Diskusi subbagian Umum' },
  { name: 'UKK', description: 'Diskusi tim Unit Kepatuhan Internal / UKK' },
];

let forumInitPromise = null;

async function ensureForumReady() {
  if (!forumInitPromise) {
    forumInitPromise = (async () => {
      await ForumChannel.sync({ alter: false });
      await ForumMessage.sync({ alter: false });
      await ForumAttachment.sync({ alter: false });
      await ForumReadState.sync({ alter: false });

      await ForumChannel.findOrCreate({
        where: { slug: 'umum' },
        defaults: {
          slug: 'umum',
          name: 'Forum Umum',
          description: 'Ruang diskusi utama seluruh anggota BPS Kota Surabaya',
          type: 'general',
          department: null,
          created_by: null,
          last_message_at: new Date(),
        },
      });

      for (const team of DEFAULT_TEAM_CHANNELS) {
        const slug = `tim-${team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        await ForumChannel.findOrCreate({
          where: { slug },
          defaults: {
            slug,
            name: `Tim ${team.name}`,
            description: team.description,
            type: 'team',
            department: team.name,
            created_by: null,
            last_message_at: new Date(),
          },
        });
      }
    })().catch((err) => {
      forumInitPromise = null;
      throw err;
    });
  }
  return forumInitPromise;
}

function slugifyChannelName(name) {
  const base = String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || 'topik'}-${suffix}`;
}

function isAllowedMime(mime) {
  if (!mime) return false;
  if (ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p))) return true;
  return ALLOWED_MIME_EXACT.has(mime);
}

function messageIncludes() {
  return [
    {
      model: User,
      as: 'sender',
      attributes: SENDER_ATTRIBUTES,
    },
    {
      model: SOPDocument,
      as: 'sop',
      attributes: SOP_ATTRIBUTES,
      required: false,
    },
    {
      model: ForumMessage,
      as: 'replyTo',
      attributes: ['id', 'user_id', 'content', 'attachment_name', 'sop_id', 'is_deleted', 'created_at'],
      required: false,
      include: [
        {
          model: User,
          as: 'sender',
          attributes: ['id', 'full_name', 'role', 'department', 'avatar_url'],
        },
      ],
    },
  ];
}

async function upsertReadState(userId, channelId) {
  const now = new Date();
  const existing = await ForumReadState.findOne({
    where: { user_id: userId, channel_id: channelId },
  });
  if (existing) {
    await existing.update({ last_read_at: now });
  } else {
    await ForumReadState.create({
      user_id: userId,
      channel_id: channelId,
      last_read_at: now,
    });
  }
  return now;
}

async function getUnreadCountsForUser(userId, channels) {
  const readStates = await ForumReadState.findAll({
    where: { user_id: userId },
  });
  const readMap = new Map(readStates.map((r) => [r.channel_id, r.last_read_at]));

  const counts = {};
  let totalUnread = 0;

  await Promise.all(
    channels.map(async (ch) => {
      const lastReadAt = readMap.get(ch.id);
      const where = {
        channel_id: ch.id,
        is_deleted: false,
        user_id: { [Op.ne]: userId },
      };
      if (lastReadAt) {
        where.created_at = { [Op.gt]: lastReadAt };
      }
      const unread = await ForumMessage.count({ where });
      counts[ch.id] = unread;
      totalUnread += unread;
    })
  );

  return { counts, totalUnread };
}

function handleUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ detail: 'Ukuran file maksimal 5MB.' });
      }
      return res.status(400).json({ detail: err.message || 'Gagal memproses file upload.' });
    }
    next();
  });
}

// GET /api/forum/unread-count — ringkasan jumlah pesan belum dibaca untuk badge sidebar
router.get('/unread-count', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const channels = await ForumChannel.findAll({
      where: { is_archived: false },
      attributes: ['id'],
    });
    const { counts, totalUnread } = await getUnreadCountsForUser(req.user.id, channels);
    return res.json({ total_unread: totalUnread, by_channel: counts });
  } catch (err) {
    console.error('❌ Forum unread-count error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/forum/channels — semua channel/topik forum + unread & pesan terakhir
router.get('/channels', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const channels = await ForumChannel.findAll({
      where: { is_archived: false },
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'full_name', 'role', 'department'],
          required: false,
        },
      ],
      order: [['last_message_at', 'DESC'], ['name', 'ASC']],
    });

    const { counts, totalUnread } = await getUnreadCountsForUser(req.user.id, channels);

    const enriched = await Promise.all(
      channels.map(async (ch) => {
        const [lastMsg, msgCount] = await Promise.all([
          ForumMessage.findOne({
            where: { channel_id: ch.id, is_deleted: false },
            order: [['created_at', 'DESC']],
            include: [{ model: User, as: 'sender', attributes: ['id', 'full_name'] }],
          }),
          ForumMessage.count({ where: { channel_id: ch.id, is_deleted: false } }),
        ]);

        const plain = ch.toJSON();
        return {
          ...plain,
          unread_count: counts[ch.id] || 0,
          message_count: msgCount,
          last_message: lastMsg
            ? {
                id: lastMsg.id,
                content: lastMsg.content,
                attachment_name: lastMsg.attachment_name,
                sop_id: lastMsg.sop_id,
                created_at: lastMsg.created_at,
                sender_name: lastMsg.sender?.full_name || 'Anggota',
              }
            : null,
        };
      })
    );

    const typeRank = { general: 0, topic: 1, team: 2 };
    enriched.sort((a, b) => {
      const rankDiff = (typeRank[a.type] ?? 3) - (typeRank[b.type] ?? 3);
      if (rankDiff !== 0) return rankDiff;
      if (a.type === 'team' && b.type === 'team') {
        return a.name.localeCompare(b.name, 'id');
      }
      return new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime();
    });

    return res.json({ channels: enriched, total_unread: totalUnread });
  } catch (err) {
    console.error('❌ Forum list channels error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/forum/channels — buat topik diskusi baru
router.post('/channels', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const cleanName = String(req.body?.name || '').trim();
    const cleanDesc = String(req.body?.description || '').trim();

    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({ detail: 'Nama topik harus antara 2 hingga 100 karakter.' });
    }

    const channel = await ForumChannel.create({
      slug: slugifyChannelName(cleanName),
      name: cleanName,
      description: cleanDesc ? cleanDesc.slice(0, 500) : null,
      type: 'topic',
      department: req.user.department || null,
      created_by: req.user.id,
      last_message_at: new Date(),
    });

    await upsertReadState(req.user.id, channel.id);

    const fullChannel = await ForumChannel.findByPk(channel.id, {
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'full_name', 'role', 'department'],
          required: false,
        },
      ],
    });

    return res.status(201).json({
      ...fullChannel.toJSON(),
      unread_count: 0,
      message_count: 0,
      last_message: null,
    });
  } catch (err) {
    console.error('❌ Create forum channel error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// DELETE /api/forum/channels/:channelId — arsip/hapus topik buatan pengguna
router.delete('/channels/:channelId', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const channel = await ForumChannel.findByPk(req.params.channelId);
    if (!channel || channel.is_archived) {
      return res.status(404).json({ detail: 'Topik forum tidak ditemukan.' });
    }
    if (channel.type !== 'topic') {
      return res.status(400).json({ detail: 'Channel bawaan sistem tidak dapat dihapus.' });
    }

    const isModerator = ['admin', 'kepala_bagian'].includes(req.user.role);
    if (channel.created_by !== req.user.id && !isModerator) {
      return res.status(403).json({ detail: 'Hanya pembuat topik atau Admin/Kepala Bagian yang dapat menghapus topik ini.' });
    }

    await channel.update({ is_archived: true });
    return res.json({ message: 'Topik diskusi berhasil dihapus.' });
  } catch (err) {
    console.error('❌ Delete forum channel error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/forum/channels/read-all — tandai semua channel telah dibaca
router.post('/channels/read-all', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const channels = await ForumChannel.findAll({
      where: { is_archived: false },
      attributes: ['id'],
    });
    await Promise.all(channels.map((ch) => upsertReadState(req.user.id, ch.id)));
    return res.json({ message: 'Semua ruang diskusi ditandai telah dibaca.' });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/forum/channels/:channelId/read — tandai satu channel telah dibaca
router.post('/channels/:channelId/read', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const channel = await ForumChannel.findByPk(req.params.channelId);
    if (!channel || channel.is_archived) {
      return res.status(404).json({ detail: 'Ruang diskusi tidak ditemukan.' });
    }
    const lastReadAt = await upsertReadState(req.user.id, channel.id);
    return res.json({ channel_id: channel.id, last_read_at: lastReadAt });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/forum/channels/:channelId/messages — ambil daftar pesan dalam channel
router.get('/channels/:channelId/messages', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const channel = await ForumChannel.findByPk(req.params.channelId);
    if (!channel || channel.is_archived) {
      return res.status(404).json({ detail: 'Ruang diskusi tidak ditemukan.' });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);
    const where = { channel_id: channel.id };
    if (req.query.before) {
      const d = new Date(req.query.before);
      if (!isNaN(d.getTime())) {
        where.created_at = { [Op.lt]: d };
      }
    }

    const rows = await ForumMessage.findAll({
      where,
      include: messageIncludes(),
      order: [['created_at', 'DESC']],
      limit,
    });

    if (req.query.markRead === 'true') {
      await upsertReadState(req.user.id, channel.id);
    }

    return res.json({
      channel_id: channel.id,
      messages: rows.reverse(),
    });
  } catch (err) {
    console.error('❌ Forum list messages error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/forum/channels/:channelId/messages — kirim pesan baru (teks / reply / SOP / lampiran)
router.post('/channels/:channelId/messages', requireAuth, handleUpload, async (req, res) => {
  try {
    await ensureForumReady();
    const channel = await ForumChannel.findByPk(req.params.channelId);
    if (!channel || channel.is_archived) {
      return res.status(404).json({ detail: 'Ruang diskusi tidak ditemukan.' });
    }

    const content = String(req.body?.content || '').trim();
    const replyToId = req.body?.reply_to_id ? String(req.body.reply_to_id).trim() : null;
    const sopId = req.body?.sop_id ? String(req.body.sop_id).trim() : null;
    const file = req.file || null;

    if (!content && !file && !sopId) {
      return res.status(400).json({ detail: 'Pesan tidak boleh kosong. Tulis pesan, tautkan SOP, atau lampirkan file.' });
    }

    if (replyToId) {
      const targetMsg = await ForumMessage.findOne({
        where: { id: replyToId, channel_id: channel.id },
      });
      if (!targetMsg) {
        return res.status(400).json({ detail: 'Pesan yang dibalas tidak ditemukan di ruang ini.' });
      }
    }

    if (sopId) {
      const targetSop = await SOPDocument.findByPk(sopId, { attributes: ['id'] });
      if (!targetSop) {
        return res.status(400).json({ detail: 'Dokumen SOP yang ditautkan tidak ditemukan.' });
      }
    }

    let attachmentMeta = {
      attachment_id: null,
      attachment_name: null,
      attachment_mime: null,
      attachment_size: null,
    };

    if (file) {
      if (!isAllowedMime(file.mimetype)) {
        return res.status(400).json({
          detail: 'Format file tidak didukung. Gunakan gambar (JPG/PNG/GIF/WEBP), PDF, dokumen Office, CSV, TXT, atau ZIP.',
        });
      }

      const safeFilename = (file.originalname || 'lampiran').slice(0, 255);
      const attachment = await ForumAttachment.create({
        uploader_id: req.user.id,
        channel_id: channel.id,
        original_name: safeFilename,
        mime_type: file.mimetype,
        file_size: file.size,
        file_data: file.buffer,
      });

      attachmentMeta = {
        attachment_id: attachment.id,
        attachment_name: attachment.original_name,
        attachment_mime: attachment.mime_type,
        attachment_size: attachment.file_size,
      };
    }

    const message = await ForumMessage.create({
      channel_id: channel.id,
      user_id: req.user.id,
      content,
      reply_to_id: replyToId,
      sop_id: sopId,
      ...attachmentMeta,
    });

    await Promise.all([
      channel.update({ last_message_at: message.created_at }),
      upsertReadState(req.user.id, channel.id),
    ]);

    const populated = await ForumMessage.findByPk(message.id, {
      include: messageIncludes(),
    });

    return res.status(201).json(populated);
  } catch (err) {
    console.error('❌ Forum send message error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// PATCH /api/forum/messages/:messageId — edit pesan milik sendiri
router.patch('/messages/:messageId', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const message = await ForumMessage.findByPk(req.params.messageId);
    if (!message || message.is_deleted) {
      return res.status(404).json({ detail: 'Pesan tidak ditemukan.' });
    }
    if (message.user_id !== req.user.id) {
      return res.status(403).json({ detail: 'Anda hanya dapat mengedit pesan milik Anda sendiri.' });
    }

    const content = String(req.body?.content || '').trim();
    if (!content && !message.attachment_id && !message.sop_id) {
      return res.status(400).json({ detail: 'Isi pesan tidak boleh kosong.' });
    }

    await message.update({
      content,
      is_edited: true,
      edited_at: new Date(),
    });

    const populated = await ForumMessage.findByPk(message.id, {
      include: messageIncludes(),
    });

    return res.json(populated);
  } catch (err) {
    console.error('❌ Forum edit message error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// DELETE /api/forum/messages/:messageId — hapus pesan (pemilik atau Admin/Kepala Bagian)
router.delete('/messages/:messageId', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const message = await ForumMessage.findByPk(req.params.messageId);
    if (!message || message.is_deleted) {
      return res.status(404).json({ detail: 'Pesan tidak ditemukan.' });
    }

    const isModerator = ['admin', 'kepala_bagian'].includes(req.user.role);
    if (message.user_id !== req.user.id && !isModerator) {
      return res.status(403).json({ detail: 'Anda tidak memiliki izin menghapus pesan ini.' });
    }

    const oldAttachmentId = message.attachment_id;
    await message.update({
      content: '',
      sop_id: null,
      attachment_id: null,
      attachment_name: null,
      attachment_mime: null,
      attachment_size: null,
      is_deleted: true,
    });

    if (oldAttachmentId) {
      await ForumAttachment.destroy({ where: { id: oldAttachmentId } }).catch(() => {});
    }

    const populated = await ForumMessage.findByPk(message.id, {
      include: messageIncludes(),
    });

    return res.json(populated);
  } catch (err) {
    console.error('❌ Forum delete message error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/forum/attachments/:attachmentId — unduh atau preview lampiran chat (mendukung ?token= untuk <img>)
router.get('/attachments/:attachmentId', async (req, res) => {
  try {
    await ensureForumReady();

    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.query.token) {
      token = String(req.query.token);
    }

    if (!token) {
      return res.status(401).json({ detail: 'Could not validate credentials' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET || 'secret-key-sop-bps-surabaya');
    const caller = await User.findByPk(payload.id, { attributes: ['id'] });
    if (!caller) {
      return res.status(401).json({ detail: 'Could not validate credentials' });
    }

    const attachment = await ForumAttachment.findByPk(req.params.attachmentId);
    if (!attachment) {
      return res.status(404).json({ detail: 'Lampiran tidak ditemukan.' });
    }

    const isInline =
      attachment.mime_type.startsWith('image/') || attachment.mime_type === 'application/pdf';
    const dispositionType = req.query.download === '1' || !isInline ? 'attachment' : 'inline';
    const encodedName = encodeURIComponent(attachment.original_name);

    res.setHeader('Content-Type', attachment.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${dispositionType}; filename*=UTF-8''${encodedName}`
    );
    res.setHeader('Cache-Control', 'private, max-age=86400');

    return res.send(attachment.file_data);
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ detail: 'Token tidak valid atau kedaluwarsa' });
    }
    console.error('❌ Forum attachment error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/forum/members — daftar anggota & profil masing-masing
router.get('/members', requireAuth, async (req, res) => {
  try {
    await ensureForumReady();
    const users = await User.findAll({
      attributes: SENDER_ATTRIBUTES,
      order: [['full_name', 'ASC']],
    });
    return res.json(users);
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/forum/sops — daftar ringkas SOP untuk tautan/mention di chat
router.get('/sops', requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const where = q
      ? {
          [Op.or]: [
            { code: { [Op.like]: `%${q}%` } },
            { title: { [Op.like]: `%${q}%` } },
            { department: { [Op.like]: `%${q}%` } },
          ],
        }
      : {};

    const sops = await SOPDocument.findAll({
      where,
      attributes: SOP_ATTRIBUTES,
      order: [['updated_at', 'DESC']],
      limit: 50,
    });
    return res.json(sops);
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

module.exports = router;
