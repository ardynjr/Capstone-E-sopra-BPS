const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { User } = require('../models');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/register — Pendaftaran publik dinonaktifkan; akun dibuat oleh Admin di Manajemen Akun
router.post('/register', async (req, res) => {
  return res.status(403).json({
    detail: 'Pendaftaran akun baru hanya dapat dilakukan oleh Administrator melalui menu Manajemen Akun.',
  });
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    console.log(`🔐 Login attempt: ${email}`);

    const user = await User.findOne({ where: { email } });
    if (!user) {
      console.log(`❌ User not found: ${email}`);
      return res.status(404).json({ detail: 'User tidak ditemukan. Email belum terdaftar di sistem.' });
    }

    if (user.is_active === false) {
      console.log(`⛔ Inactive user login attempt: ${email}`);
      return res.status(403).json({ detail: 'Akun Anda sedang dinonaktifkan. Silakan hubungi Administrator.' });
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      console.log(`❌ Password invalid untuk: ${email}`);
      return res.status(400).json({ detail: 'Password salah. Silakan periksa kembali password Anda.' });
    }

    console.log(`✅ Login berhasil: ${email}`);

    // Update last_login
    await user.update({ last_login: new Date() });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'secret-key-sop-bps-surabaya',
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }  // 8 jam = 1 sesi kerja penuh
    );

    return res.json({
      access_token: token,
      token_type: 'bearer',
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        department: user.department,
        is_active: user.is_active,
        avatar_url: user.avatar_url,
        phone: user.phone,
        join_date: user.join_date,
        last_login: user.last_login,
      },
    });
  } catch (err) {
    console.error('❌ Login error:', err);
    return res.status(500).json({ detail: err.message });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  const { password_hash: _, ...userResponse } = req.user.toJSON();
  return res.json(userResponse);
});

module.exports = router;
