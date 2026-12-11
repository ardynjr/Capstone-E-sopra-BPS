const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const { sequelize, User, ActivityLog } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  buildUserImportTemplateBuffer,
  parseAndValidateUserExcel,
} = require('../services/userExcelService');

const router = express.Router();

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function handleExcelUpload(req, res, next) {
  uploadExcel.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ detail: 'Ukuran file Excel maksimal 5MB.' });
      }
      return res.status(400).json({ detail: err.message || 'Gagal membaca file upload.' });
    }
    if (!req.file) {
      return res.status(400).json({ detail: 'Pilih file Excel (.xlsx) terlebih dahulu.' });
    }
    const lowerName = String(req.file.originalname || '').toLowerCase();
    if (!lowerName.endsWith('.xlsx')) {
      return res.status(400).json({
        detail: 'Format file harus .xlsx sesuai template resmi E-SOPRA.',
      });
    }
    next();
  });
}

const ALLOWED_ROLES = ['admin', 'kepala_bagian', 'ketua_tim', 'staf'];

function sanitizeUser(userInstance) {
  const plain = typeof userInstance.toJSON === 'function' ? userInstance.toJSON() : { ...userInstance };
  delete plain.password_hash;
  return plain;
}

async function logUserActivity(actorId, action, description) {
  try {
    await ActivityLog.create({
      id: uuidv4(),
      user_id: actorId,
      sop_id: null,
      action,
      description,
    });
  } catch (err) {
    console.warn('⚠️ Log user activity failed:', err.message);
  }
}

// GET /api/users — semua user
router.get('/', requireAuth, async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: ['password_hash'] },
      order: [['created_at', 'DESC'], ['full_name', 'ASC']],
    });
    return res.json(users);
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/users/me — profil user yang sedang login
router.get('/me', requireAuth, (req, res) => {
  return res.json(sanitizeUser(req.user));
});

// PUT /api/users/me — update profil sendiri
router.put('/me', requireAuth, async (req, res) => {
  try {
    const { full_name, email, phone, department } = req.body;

    if (email) {
      const cleanEmail = String(email).trim().toLowerCase();
      const existing = await User.findOne({ where: { email: cleanEmail } });
      if (existing && existing.id !== req.user.id) {
        return res.status(400).json({ detail: 'Email sudah digunakan oleh akun lain' });
      }
    }

    const updates = {};
    if (full_name !== undefined) updates.full_name = String(full_name).trim();
    if (email !== undefined) updates.email = String(email).trim().toLowerCase();
    if (phone !== undefined) updates.phone = phone ? String(phone).trim() : null;
    if (department !== undefined) updates.department = String(department).trim();

    await req.user.update(updates);
    return res.json({ message: 'Profil berhasil diperbarui', user: sanitizeUser(req.user) });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// PUT /api/users/me/avatar — update avatar foto profil
router.put('/me/avatar', requireAuth, async (req, res) => {
  try {
    const { avatar_url } = req.body;
    await req.user.update({ avatar_url: avatar_url || '' });

    return res.json({
      message: 'Foto profil berhasil diperbarui',
      avatar_url: req.user.avatar_url,
      user: sanitizeUser(req.user),
    });
  } catch (err) {
    console.error('Error updating avatar:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// PUT /api/users/me/password — ubah password sendiri
router.put('/me/password', requireAuth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json({ detail: 'Password lama dan baru wajib diisi' });
    }
    if (String(new_password).length < 6) {
      return res.status(400).json({ detail: 'Password baru minimal 6 karakter' });
    }

    const isValid = await bcrypt.compare(current_password, req.user.password_hash);
    if (!isValid) {
      return res.status(400).json({ detail: 'Password saat ini salah' });
    }

    const salt = await bcrypt.genSalt(12);
    const password_hash = await bcrypt.hash(new_password, salt);
    await req.user.update({ password_hash });

    return res.json({ message: 'Password berhasil diperbarui' });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// POST /api/users — Admin/Kepala Bagian tambah akun anggota baru
router.post('/', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    const { full_name, email, password, role = 'staf', department, phone, join_date, is_active = true } = req.body;

    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanDept = String(department || '').trim();
    const cleanRole = String(role || 'staf').trim();

    if (!cleanName || !cleanEmail || !password || !cleanDept) {
      return res.status(400).json({
        detail: 'Nama lengkap, email, password, dan tim/bagian wajib diisi.',
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ detail: 'Format email tidak valid.' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ detail: 'Password minimal 6 karakter.' });
    }

    if (!ALLOWED_ROLES.includes(cleanRole)) {
      return res.status(400).json({ detail: 'Role tidak valid.' });
    }

    if (cleanRole === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({
        detail: 'Hanya Administrator yang dapat membuat akun dengan role Administrator.',
      });
    }

    const existing = await User.findOne({ where: { email: cleanEmail } });
    if (existing) {
      return res.status(400).json({
        detail: `Email "${cleanEmail}" sudah terdaftar di sistem.`,
      });
    }

    const salt = await bcrypt.genSalt(12);
    const password_hash = await bcrypt.hash(String(password), salt);

    const created = await User.create({
      id: uuidv4(),
      email: cleanEmail,
      password_hash,
      full_name: cleanName,
      role: cleanRole,
      department: cleanDept,
      phone: phone ? String(phone).trim() : null,
      is_active: Boolean(is_active),
      join_date: join_date && /^\d{4}-\d{2}-\d{2}$/.test(String(join_date).trim())
        ? String(join_date).trim()
        : new Date(),
    });

    await logUserActivity(
      req.user.id,
      'CREATE_USER',
      `${req.user.full_name} menambahkan akun baru: ${cleanName} (${cleanEmail} • ${cleanRole})`
    );

    return res.status(201).json({
      message: 'Akun anggota baru berhasil dibuat.',
      user: sanitizeUser(created),
    });
  } catch (err) {
    console.error('❌ Create user error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/users/import-template — unduh template Excel (.xlsx) komplit untuk tambah akun massal
router.get('/import-template', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    const buffer = await buildUserImportTemplateBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="template_import_akun_esopra.xlsx"'
    );
    return res.send(buffer);
  } catch (err) {
    console.error('❌ Generate Excel template error:', err);
    return res.status(500).json({ detail: err.message || 'Gagal membuat template Excel.' });
  }
});

// POST /api/users/import/preview — validasi & preview hasil isi Excel sebelum diimpor
router.post(
  '/import/preview',
  requireAuth,
  requireRole(['admin', 'kepala_bagian']),
  handleExcelUpload,
  async (req, res) => {
    try {
      const result = await parseAndValidateUserExcel(req.file.buffer, req.user.role);
      const previewRows = result.rows.map(({ password, ...rest }) => ({
        ...rest,
        password_preview: rest.password_source === 'default' ? result.defaultPassword : 'Custom (tersimpan)',
      }));

      return res.json({
        valid: result.valid,
        detail: result.detail,
        missingColumns: result.missingColumns,
        defaultPassword: result.defaultPassword,
        summary: result.summary,
        rows: previewRows,
      });
    } catch (err) {
      console.error('❌ Preview Excel import error:', err);
      return res.status(400).json({
        detail: 'File Excel tidak dapat dibaca. Pastikan memakai template resmi (.xlsx).',
      });
    }
  }
);

// POST /api/users/import — import akun massal (TOLAK seluruh file jika ada baris tidak komplit/error)
router.post(
  '/import',
  requireAuth,
  requireRole(['admin', 'kepala_bagian']),
  handleExcelUpload,
  async (req, res) => {
    try {
      const result = await parseAndValidateUserExcel(req.file.buffer, req.user.role);

      if (!result.valid) {
        const previewRows = result.rows.map(({ password, ...rest }) => ({
          ...rest,
          password_preview: rest.password_source === 'default' ? result.defaultPassword : 'Custom',
        }));
        return res.status(400).json({
          detail: result.detail || 'Template tidak komplit. Upload ditolak.',
          validation: {
            valid: false,
            missingColumns: result.missingColumns,
            summary: result.summary,
            rows: previewRows,
          },
        });
      }

      // Hash password sekali per nilai password unik agar proses cepat
      const hashCache = new Map();
      for (const row of result.rows) {
        if (!hashCache.has(row.password)) {
          const salt = await bcrypt.genSalt(10);
          hashCache.set(row.password, await bcrypt.hash(row.password, salt));
        }
      }

      const createdUsers = await sequelize.transaction(async (t) => {
        const inserted = [];
        for (const row of result.rows) {
          const user = await User.create(
            {
              id: uuidv4(),
              email: row.email,
              password_hash: hashCache.get(row.password),
              full_name: row.full_name,
              role: row.role,
              department: row.department,
              phone: row.phone,
              is_active: row.is_active,
              join_date: row.join_date,
            },
            { transaction: t }
          );
          inserted.push(sanitizeUser(user));
        }
        return inserted;
      });

      await logUserActivity(
        req.user.id,
        'BULK_IMPORT_USERS',
        `${req.user.full_name} mengimpor ${createdUsers.length} akun anggota melalui Excel`
      );

      return res.status(201).json({
        message: `${createdUsers.length} akun anggota berhasil diimpor dari Excel.`,
        count: createdUsers.length,
        users: createdUsers,
      });
    } catch (err) {
      console.error('❌ Bulk Excel import error:', err);
      return res.status(500).json({ detail: err.message || 'Gagal mengimpor akun dari Excel.' });
    }
  }
);

// GET /api/users/:id — detail user by ID
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id, { attributes: { exclude: ['password_hash'] } });
    if (!user) return res.status(404).json({ detail: 'User tidak ditemukan' });
    return res.json(user);
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// PUT /api/users/:id — Admin/Kepala Bagian edit akun anggota
router.put('/:id', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    const target = await User.findByPk(req.params.id);
    if (!target) {
      return res.status(404).json({ detail: 'Akun pengguna tidak ditemukan.' });
    }

    if (target.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ detail: 'Hanya Administrator yang dapat mengubah akun Administrator.' });
    }

    const { full_name, email, role, department, phone, is_active, password, new_password, join_date, clear_avatar } = req.body;
    const updates = {};

    if (full_name !== undefined) {
      const cleanName = String(full_name).trim();
      if (!cleanName) return res.status(400).json({ detail: 'Nama lengkap tidak boleh kosong.' });
      updates.full_name = cleanName;
    }

    if (email !== undefined) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ detail: 'Format email tidak valid.' });
      }
      const existing = await User.findOne({ where: { email: cleanEmail } });
      if (existing && existing.id !== target.id) {
        return res.status(400).json({ detail: 'Email sudah digunakan oleh akun lain.' });
      }
      updates.email = cleanEmail;
    }

    if (role !== undefined) {
      const cleanRole = String(role).trim();
      if (!ALLOWED_ROLES.includes(cleanRole)) {
        return res.status(400).json({ detail: 'Role tidak valid.' });
      }
      if (cleanRole === 'admin' && req.user.role !== 'admin') {
        return res.status(403).json({ detail: 'Hanya Administrator yang dapat menetapkan role Administrator.' });
      }
      if (target.id === req.user.id && cleanRole !== target.role) {
        return res.status(400).json({ detail: 'Anda tidak dapat mengubah role akun Anda sendiri.' });
      }
      updates.role = cleanRole;
    }

    if (department !== undefined) {
      updates.department = String(department).trim();
    }

    if (phone !== undefined) {
      updates.phone = phone ? String(phone).trim() : null;
    }

    if (join_date !== undefined && join_date !== null && String(join_date).trim() !== '') {
      const cleanJoin = String(join_date).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanJoin)) {
        updates.join_date = cleanJoin;
      }
    }

    if (clear_avatar === true) {
      updates.avatar_url = '';
    }

    const rawPassword = new_password !== undefined ? new_password : password;
    if (rawPassword !== undefined && String(rawPassword).length > 0) {
      if (String(rawPassword).length < 6) {
        return res.status(400).json({ detail: 'Password baru minimal 6 karakter.' });
      }
      const salt = await bcrypt.genSalt(12);
      updates.password_hash = await bcrypt.hash(String(rawPassword), salt);
    }

    if (is_active !== undefined) {
      const nextActive = Boolean(is_active);
      if (target.id === req.user.id && !nextActive) {
        return res.status(400).json({ detail: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      }
      if (target.role === 'admin' && !nextActive) {
        const activeAdmins = await User.count({ where: { role: 'admin', is_active: true } });
        if (activeAdmins <= 1 && target.is_active) {
          return res.status(400).json({ detail: 'Minimal harus ada 1 Administrator yang aktif.' });
        }
      }
      updates.is_active = nextActive;
    }

    await target.update(updates);

    await logUserActivity(
      req.user.id,
      'UPDATE_USER',
      `${req.user.full_name} memperbarui akun ${target.full_name} (${target.email})`
    );

    return res.json({
      message: 'Data akun berhasil diperbarui.',
      user: sanitizeUser(target),
    });
  } catch (err) {
    console.error('❌ Update user error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// PUT /api/users/:id/password — Admin/Kepala Bagian reset password akun anggota
router.put('/:id/password', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    const target = await User.findByPk(req.params.id);
    if (!target) {
      return res.status(404).json({ detail: 'Akun pengguna tidak ditemukan.' });
    }

    if (target.role === 'admin' && req.user.role !== 'admin' && target.id !== req.user.id) {
      return res.status(403).json({ detail: 'Hanya Administrator yang dapat mereset password Administrator.' });
    }

    const newPassword = String(req.body?.new_password || '');
    if (newPassword.length < 6) {
      return res.status(400).json({ detail: 'Password baru minimal 6 karakter.' });
    }

    const salt = await bcrypt.genSalt(12);
    const password_hash = await bcrypt.hash(newPassword, salt);
    await target.update({ password_hash });

    await logUserActivity(
      req.user.id,
      'RESET_USER_PASSWORD',
      `${req.user.full_name} mereset password akun ${target.full_name} (${target.email})`
    );

    return res.json({ message: `Password untuk ${target.full_name} berhasil direset.` });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// PATCH /api/users/:id/status — Aktifkan / nonaktifkan akun
router.patch('/:id/status', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    const target = await User.findByPk(req.params.id);
    if (!target) {
      return res.status(404).json({ detail: 'Akun pengguna tidak ditemukan.' });
    }

    if (target.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ detail: 'Hanya Administrator yang dapat mengubah status Administrator.' });
    }

    const nextActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : !target.is_active;
    if (target.id === req.user.id && !nextActive) {
      return res.status(400).json({ detail: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
    }
    if (target.role === 'admin' && !nextActive) {
      const activeAdmins = await User.count({ where: { role: 'admin', is_active: true } });
      if (activeAdmins <= 1 && target.is_active) {
        return res.status(400).json({ detail: 'Minimal harus ada 1 Administrator yang aktif.' });
      }
    }

    await target.update({ is_active: nextActive });
    await logUserActivity(
      req.user.id,
      'TOGGLE_USER_STATUS',
      `${req.user.full_name} ${nextActive ? 'mengaktifkan' : 'menonaktifkan'} akun ${target.full_name}`
    );

    return res.json({
      message: `Akun berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      user: sanitizeUser(target),
    });
  } catch (err) {
    return res.status(500).json({ detail: err.message });
  }
});

// DELETE /api/users/:id — Hapus akun permanen
router.delete('/:id', requireAuth, requireRole(['admin', 'kepala_bagian']), async (req, res) => {
  try {
    const target = await User.findByPk(req.params.id);
    if (!target) {
      return res.status(404).json({ detail: 'Akun pengguna tidak ditemukan.' });
    }

    if (target.id === req.user.id) {
      return res.status(400).json({ detail: 'Anda tidak dapat menghapus akun Anda sendiri.' });
    }

    if (target.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ detail: 'Hanya Administrator yang dapat menghapus akun Administrator.' });
    }

    if (target.role === 'admin') {
      const totalAdmins = await User.count({ where: { role: 'admin' } });
      if (totalAdmins <= 1) {
        return res.status(400).json({ detail: 'Tidak dapat menghapus Administrator terakhir.' });
      }
    }

    const snapshot = `${target.full_name} (${target.email})`;
    await target.destroy();

    await logUserActivity(
      req.user.id,
      'DELETE_USER',
      `${req.user.full_name} menghapus akun ${snapshot}`
    );

    return res.json({ message: `Akun ${snapshot} berhasil dihapus.` });
  } catch (err) {
    if (err.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({
        detail: 'Akun ini memiliki riwayat SOP, revisi, atau pesan forum sehingga tidak bisa dihapus permanen. Gunakan fitur Nonaktifkan Akun sebagai gantinya.',
      });
    }
    return res.status(500).json({ detail: err.message });
  }
});

module.exports = router;
