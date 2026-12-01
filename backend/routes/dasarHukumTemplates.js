const express = require('express');
const { DasarHukumTemplate, User } = require('../models');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const DEFAULT_TEMPLATES = [
  {
    id: 'default-permintaan-data',
    sop_title: 'PERMINTAAN DATA',
    is_default: true,
    items: [
      'Undang-Undang Nomor 14 Tahun 2008 Tentang Keterbukaan Informasi Publik',
      'Peraturan Pemerintah Nomor 61 Tahun 2010 Tentang Pelaksanaan Undang-Undang Nomor 14 Tahun 2008 Tentang Keterbukaan Informasi Publik',
      'Peraturan Presiden Nomor 95 Tahun 2018 Tentang Sistem Pemerintah Berbasis Elektronik',
      'Peraturan Presiden Nomor 39 Tahun 2019 Tentang Satu Data Indonesia',
    ],
  },
  {
    id: 'default-ground-check',
    sop_title: 'SOP GROUND CHECK',
    is_default: true,
    items: [
      'Undang-Undang Nomor 16 Tahun 1997 Tentang Statistik',
      'Keputusan Presiden Nomor 86 Tahun 2007 Tentang Badan Pusat Statistik',
      'Peraturan Kepala Badan Pusat Statistik Nomor 7 Tahun 2008 Tentang Organisasi dan Tata Kerja Badan Pusat Statistik',
      'Keputusan Kepala Badan Pusat Statistik Nomor 121 Tahun 2001 Tentang Organisasi Dan Tata Kerja Perwakilan BPS Di Daerah',
      'Keputusan Kepala BPS Nomor 003 Tahun 2002 Tentang Uraian Tugas Bagian, Bidang, Subbagian, dan Seksi Perwakilan BPS di Daerah',
    ],
  },
  {
    id: 'default-spak',
    sop_title: 'SURVEI PERILAKU ANTI KORUPSI',
    is_default: true,
    items: [
      'Undang-Undang Nomor 16 Tahun 1997 Tentang Statistik',
      'Keputusan Presiden Nomor 86 Tahun 2007 Tentang Badan Pusat Statistik',
      'Peraturan Kepala Badan Pusat Statistik Nomor 7 Tahun 2008 Tentang Organisasi dan Tata Kerja Badan Pusat Statistik',
      'Keputusan Kepala Badan Pusat Statistik Nomor 121 Tahun 2001 Tentang Organisasi Dan Tata Kerja Perwakilan BPS Di Daerah',
      'Keputusan Kepala BPS Nomor 003 Tahun 2002 Tentang Uraian Tugas Bagian, Bidang, Subbagian, dan Seksi Perwakilan BPS di Daerah',
    ],
  },
  {
    id: 'default-podes',
    sop_title: 'SOP Pendataan Potensi Desa (Podes)',
    is_default: true,
    items: [
      'Undang-Undang Nomor 16 Tahun 1997 Tentang Statistik',
      'Keputusan Presiden Nomor 86 Tahun 2007 Tentang Badan Pusat Statistik',
      'Peraturan Kepala Badan Pusat Statistik Nomor 7 Tahun 2008 Tentang Organisasi dan Tata Kerja Badan Pusat Statistik',
    ],
  },
];

let initPromise = null;

function parseItemsField(raw) {
  let current = raw;
  for (let i = 0; i < 2; i++) {
    if (typeof current === 'string') {
      try {
        current = JSON.parse(current);
      } catch {
        break;
      }
    }
  }
  if (!Array.isArray(current)) return [];
  return current.map((item) => String(item || '').trim()).filter(Boolean);
}

function serializeTemplate(row) {
  const plain = typeof row.toJSON === 'function' ? row.toJSON() : { ...row };
  plain.items = parseItemsField(plain.items);
  return plain;
}

async function ensureTemplatesReady() {
  if (!initPromise) {
    initPromise = (async () => {
      await DasarHukumTemplate.sync({ alter: false });
      for (const tpl of DEFAULT_TEMPLATES) {
        await DasarHukumTemplate.findOrCreate({
          where: { id: tpl.id },
          defaults: {
            id: tpl.id,
            sop_title: tpl.sop_title,
            items: tpl.items,
            is_default: true,
            created_by: null,
          },
        });
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

// GET /api/dasar-hukum-templates — daftar template dasar hukum per SOP
router.get('/', requireAuth, async (req, res) => {
  try {
    await ensureTemplatesReady();
    const templates = await DasarHukumTemplate.findAll({
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'full_name', 'department'],
          required: false,
        },
      ],
      order: [['is_default', 'DESC'], ['created_at', 'ASC']],
    });
    return res.json(templates.map(serializeTemplate));
  } catch (err) {
    console.error('❌ List dasar hukum templates error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/dasar-hukum-templates — tambah template dasar hukum baru per SOP
router.post('/', requireAuth, async (req, res) => {
  try {
    await ensureTemplatesReady();
    const sopTitle = String(req.body?.sop_title || '').trim();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const cleanItems = rawItems
      .map((item) => String(item || '').trim())
      .filter(Boolean);

    if (!sopTitle || sopTitle.length < 2) {
      return res.status(400).json({ detail: 'Judul SOP wajib diisi (minimal 2 karakter).' });
    }
    if (cleanItems.length === 0) {
      return res.status(400).json({ detail: 'Minimal harus ada 1 poin dasar hukum.' });
    }

    const created = await DasarHukumTemplate.create({
      sop_title: sopTitle,
      items: cleanItems,
      is_default: false,
      created_by: req.user.id,
    });

    const full = await DasarHukumTemplate.findByPk(created.id, {
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'full_name', 'department'],
          required: false,
        },
      ],
    });

    return res.status(201).json(serializeTemplate(full));
  } catch (err) {
    console.error('❌ Create dasar hukum template error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// PUT /api/dasar-hukum-templates/:id — perbarui template (custom atau admin)
router.put('/:id', requireAuth, async (req, res) => {
  try {
    await ensureTemplatesReady();
    const tpl = await DasarHukumTemplate.findByPk(req.params.id);
    if (!tpl) {
      return res.status(404).json({ detail: 'Template dasar hukum tidak ditemukan.' });
    }

    const isModerator = ['admin', 'kepala_bagian'].includes(req.user.role);
    if (tpl.is_default && !isModerator) {
      return res.status(403).json({ detail: 'Template bawaan hanya dapat diubah oleh Admin/Kepala Bagian.' });
    }
    if (!tpl.is_default && tpl.created_by !== req.user.id && !isModerator) {
      return res.status(403).json({ detail: 'Anda hanya dapat mengubah template yang Anda buat.' });
    }

    const sopTitle = String(req.body?.sop_title || tpl.sop_title).trim();
    const rawItems = Array.isArray(req.body?.items)
      ? req.body.items
      : parseItemsField(tpl.items);
    const cleanItems = rawItems
      .map((item) => String(item || '').trim())
      .filter(Boolean);

    if (!sopTitle || cleanItems.length === 0) {
      return res.status(400).json({ detail: 'Judul SOP dan minimal 1 dasar hukum wajib diisi.' });
    }

    await tpl.update({ sop_title: sopTitle, items: cleanItems });
    return res.json(serializeTemplate(tpl));
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// DELETE /api/dasar-hukum-templates/:id — hapus template custom
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    await ensureTemplatesReady();
    const tpl = await DasarHukumTemplate.findByPk(req.params.id);
    if (!tpl) {
      return res.status(404).json({ detail: 'Template dasar hukum tidak ditemukan.' });
    }
    if (tpl.is_default) {
      return res.status(400).json({ detail: 'Template bawaan sistem tidak dapat dihapus.' });
    }

    const isModerator = ['admin', 'kepala_bagian'].includes(req.user.role);
    if (tpl.created_by !== req.user.id && !isModerator) {
      return res.status(403).json({ detail: 'Anda tidak memiliki izin menghapus template ini.' });
    }

    await tpl.destroy();
    return res.json({ message: 'Template dasar hukum berhasil dihapus.' });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

module.exports = router;
