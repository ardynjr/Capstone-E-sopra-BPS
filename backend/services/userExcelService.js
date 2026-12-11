const ExcelJS = require('exceljs');
const { User } = require('../models');

const DEFAULT_IMPORT_PASSWORD = process.env.DEFAULT_IMPORT_PASSWORD || 'Sby123456';
const DEFAULT_EMAIL_DOMAIN = 'bps-surabaya.go.id';

const TEMPLATE_COLUMNS = [
  { key: 'nama_lengkap', header: 'nama_lengkap', width: 28, required: true },
  { key: 'email', header: 'email', width: 34, required: false },
  { key: 'tim_bagian', header: 'tim_bagian', width: 24, required: true },
  { key: 'role', header: 'role', width: 18, required: false },
  { key: 'password', header: 'password', width: 18, required: false },
  { key: 'no_hp', header: 'no_hp', width: 18, required: false },
  { key: 'tanggal_bergabung', header: 'tanggal_bergabung', width: 20, required: false },
  { key: 'status_aktif', header: 'status_aktif', width: 16, required: false },
];

const BPS_TEAMS_LIST = [
  'Distribusi',
  'ZI',
  'PSS',
  'POTIK',
  'Produksi',
  'Sosial',
  'TU',
  'Neraca',
  'Humas',
  'IPDS',
  'Umum',
  'UKK',
  'Pimpinan',
  'Sistem Informasi',
  'SAKIP, ZI dan EPSS',
];

const ROLE_ALIAS_MAP = {
  staf: 'staf',
  staff: 'staf',
  ketua_tim: 'ketua_tim',
  'ketua tim': 'ketua_tim',
  kepala_bagian: 'kepala_bagian',
  'kepala bagian': 'kepala_bagian',
  admin: 'admin',
  administrator: 'admin',
};

function normalizeHeaderName(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\*/g, '')
    .replace(/\s+/g, '_');
}

function extractCellText(raw) {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'object') {
    if (Array.isArray(raw.richText)) {
      return raw.richText.map((part) => part.text || '').join('').trim();
    }
    if (raw.text !== undefined) {
      return String(raw.text || '').trim();
    }
    if (raw.result !== undefined) {
      return extractCellText(raw.result);
    }
  }
  return String(raw).trim();
}

function isValidDateYMD(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function generateAutoEmailFromName(fullName, usedEmails) {
  const baseSlug = String(fullName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 48);

  if (!baseSlug) return null;

  let candidate = `${baseSlug}@${DEFAULT_EMAIL_DOMAIN}`;
  let counter = 2;
  while (usedEmails.has(candidate)) {
    candidate = `${baseSlug}${counter}@${DEFAULT_EMAIL_DOMAIN}`;
    counter += 1;
  }
  return candidate;
}

/**
 * Membuat file template Excel (.xlsx) resmi dengan 2 sheet: Data_Akun & Petunjuk_Pengisian
 */
async function buildUserImportTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'E-SOPRA BPS Kota Surabaya';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Data_Akun', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = TEMPLATE_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell, colNumber) => {
    const colDef = TEMPLATE_COLUMNS[colNumber - 1];
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: colDef.required ? 'FF1D4ED8' : 'FF475569' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  // Format kolom no_hp dan tanggal_bergabung sebagai teks agar nol di depan / format tanggal aman
  sheet.getColumn('no_hp').numFmt = '@';
  sheet.getColumn('tanggal_bergabung').numFmt = '@';
  sheet.getColumn('password').numFmt = '@';

  // Tambahkan Data Validation dropdown pada baris 2..250
  const teamFormula = `"${BPS_TEAMS_LIST.join(',')}"`;
  const roleFormula = '"staf,ketua_tim,kepala_bagian,admin"';
  const statusFormula = '"aktif,nonaktif"';

  for (let r = 2; r <= 250; r++) {
    sheet.getCell(`C${r}`).dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: [teamFormula],
      showErrorMessage: false, // tetap boleh ketik tim custom jika ada
    };
    sheet.getCell(`D${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [roleFormula],
      errorStyle: 'stop',
      errorTitle: 'Role tidak valid',
      error: 'Pilih salah satu: staf, ketua_tim, kepala_bagian, admin',
    };
    sheet.getCell(`H${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [statusFormula],
      errorStyle: 'stop',
      errorTitle: 'Status tidak valid',
      error: 'Pilih: aktif atau nonaktif',
    };
  }

  // Sheet 2: Petunjuk Pengisian + Contoh
  const guide = workbook.addWorksheet('Petunjuk_Pengisian');
  guide.columns = [
    { header: 'Kolom', key: 'kolom', width: 22 },
    { header: 'Sifat', key: 'sifat', width: 28 },
    { header: 'Keterangan & Aturan', key: 'aturan', width: 72 },
  ];

  const guideHeader = guide.getRow(1);
  guideHeader.height = 24;
  guideHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  const guideRows = [
    {
      kolom: 'nama_lengkap',
      sifat: 'WAJIB diisi',
      aturan: 'Nama lengkap pegawai. Contoh: Budi Santoso',
    },
    {
      kolom: 'email',
      sifat: 'OPSIONAL (Bisa Otomatis)',
      aturan: `Jika dikosongkan, sistem otomatis membuat email dari nama: nama.pegawai@${DEFAULT_EMAIL_DOMAIN}. Bisa juga diisi email manual.`,
    },
    {
      kolom: 'tim_bagian',
      sifat: 'WAJIB diisi',
      aturan: `Pilih dari dropdown atau ketik nama tim. Contoh: ${BPS_TEAMS_LIST.slice(0, 12).join(', ')}`,
    },
    {
      kolom: 'role',
      sifat: 'OPSIONAL (Default: staf)',
      aturan: 'Pilihan sah: staf, ketua_tim, kepala_bagian, admin. (Hanya Administrator yang dapat mengimpor role admin).',
    },
    {
      kolom: 'password',
      sifat: `OPSIONAL (Default: ${DEFAULT_IMPORT_PASSWORD})`,
      aturan: `Jika dikosongkan, password otomatis diset menjadi "${DEFAULT_IMPORT_PASSWORD}". Bisa diganti per baris (minimal 6 karakter).`,
    },
    {
      kolom: 'no_hp',
      sifat: 'OPSIONAL',
      aturan: 'Nomor HP / WhatsApp pegawai. Contoh: 081234567890',
    },
    {
      kolom: 'tanggal_bergabung',
      sifat: 'OPSIONAL (Default: Hari ini)',
      aturan: 'Format YYYY-MM-DD, contoh: 2026-12-10.',
    },
    {
      kolom: 'status_aktif',
      sifat: 'OPSIONAL (Default: aktif)',
      aturan: 'Pilihan sah: aktif atau nonaktif.',
    },
  ];

  guideRows.forEach((row) => guide.addRow(row));
  guide.addRow({});
  const exampleTitle = guide.addRow({
    kolom: 'CONTOH PENGISIAN',
    sifat: 'Isi data Anda di sheet Data_Akun mulai baris ke-2',
    aturan: 'Penting: Jika ada 1 baris saja yang kolom wajibnya kosong atau salah format, seluruh file akan ditolak sampai komplit.',
  });
  exampleTitle.font = { bold: true, color: { argb: 'FFB45309' } };

  guide.addRow({
    kolom: 'Contoh 1 (Otomatis)',
    sifat: 'nama_lengkap: Siti Aminah | email: (kosong) | tim_bagian: IPDS | role: (kosong) | password: (kosong)',
    aturan: `Hasil: email otomatis siti.aminah@${DEFAULT_EMAIL_DOMAIN}, role staf, password ${DEFAULT_IMPORT_PASSWORD}, status aktif.`,
  });
  guide.addRow({
    kolom: 'Contoh 2 (Manual)',
    sifat: 'nama_lengkap: Andi Wijaya | email: andi.w@bps-surabaya.go.id | tim_bagian: Umum | role: ketua_tim | password: PasswordBaru123',
    aturan: 'Hasil: email, role, dan password sesuai isian manual pada baris template.',
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Mem-parse & memvalidasi file Excel import akun secara ketat (all-or-nothing)
 */
async function parseAndValidateUserExcel(fileBuffer, actorRole) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer);

  const worksheet =
    workbook.getWorksheet('Data_Akun') || workbook.worksheets[0];

  if (!worksheet) {
    return {
      valid: false,
      detail: 'File Excel kosong atau tidak memiliki worksheet yang dapat dibaca.',
      missingColumns: TEMPLATE_COLUMNS.map((c) => c.key),
      summary: { total: 0, validCount: 0, errorCount: 0 },
      rows: [],
    };
  }

  // Baca & cocokkan header baris 1
  const headerRow = worksheet.getRow(1);
  const colIndexByKey = {};
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const norm = normalizeHeaderName(extractCellText(cell.value));
    if (norm) {
      colIndexByKey[norm] = colNumber;
    }
  });

  const missingColumns = TEMPLATE_COLUMNS
    .map((c) => c.key)
    .filter((key) => !colIndexByKey[key]);

  if (missingColumns.length > 0) {
    return {
      valid: false,
      detail: `Struktur template tidak sesuai / tidak komplit. Kolom yang hilang: ${missingColumns.join(', ')}. Silakan gunakan Template Excel resmi.`,
      missingColumns,
      summary: { total: 0, validCount: 0, errorCount: 0 },
      rows: [],
    };
  }

  // Ambil seluruh email yang sudah ada di DB agar cek duplikat & auto-email akurat
  const existingUsers = await User.findAll({ attributes: ['email'] });
  const usedEmails = new Set(
    existingUsers.map((u) => String(u.email || '').trim().toLowerCase()).filter(Boolean)
  );
  const dbEmailSet = new Set(usedEmails);
  const fileEmailSet = new Set();

  const todayYmd = new Date().toISOString().slice(0, 10);
  const parsedRows = [];

  for (let rowNum = 2; rowNum <= worksheet.rowCount; rowNum++) {
    const row = worksheet.getRow(rowNum);
    const getVal = (key) => extractCellText(row.getCell(colIndexByKey[key]).value);

    const rawName = getVal('nama_lengkap');
    const rawEmail = getVal('email');
    const rawDept = getVal('tim_bagian');
    const rawRole = getVal('role');
    const rawPassword = getVal('password');
    const rawPhone = getVal('no_hp');
    const rawJoinDate = getVal('tanggal_bergabung');
    const rawStatus = getVal('status_aktif');

    const isBlankRow = ![
      rawName,
      rawEmail,
      rawDept,
      rawRole,
      rawPassword,
      rawPhone,
      rawJoinDate,
      rawStatus,
    ].some(Boolean);

    if (isBlankRow) continue;

    const errors = [];

    // 1. Nama Lengkap (wajib)
    if (!rawName) {
      errors.push('Nama lengkap wajib diisi');
    }

    // 2. Tim / Bagian (wajib)
    if (!rawDept) {
      errors.push('Tim / Bagian wajib diisi');
    }

    // 3. Role (opsional -> default 'staf')
    let resolvedRole = 'staf';
    if (rawRole) {
      const mapped = ROLE_ALIAS_MAP[rawRole.toLowerCase()];
      if (!mapped) {
        errors.push(`Role "${rawRole}" tidak valid (gunakan: staf, ketua_tim, kepala_bagian, admin)`);
      } else {
        resolvedRole = mapped;
        if (resolvedRole === 'admin' && actorRole !== 'admin') {
          errors.push('Hanya Administrator yang dapat mengimpor akun dengan role Administrator');
        }
      }
    }

    // 4. Password (opsional -> default Sby123456)
    let resolvedPassword = DEFAULT_IMPORT_PASSWORD;
    let passwordSource = 'default';
    if (rawPassword) {
      if (rawPassword.length < 6) {
        errors.push('Password minimal 6 karakter');
      } else {
        resolvedPassword = rawPassword;
        passwordSource = 'custom';
      }
    }

    // 5. Email (manual atau otomatis dari nama)
    let resolvedEmail = '';
    let emailSource = 'auto';
    if (rawEmail) {
      emailSource = 'manual';
      resolvedEmail = rawEmail.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail)) {
        errors.push(`Format email "${rawEmail}" tidak valid`);
      } else if (dbEmailSet.has(resolvedEmail)) {
        errors.push(`Email "${resolvedEmail}" sudah terdaftar di sistem`);
      } else if (fileEmailSet.has(resolvedEmail)) {
        errors.push(`Email "${resolvedEmail}" duplikat di dalam file Excel`);
      } else {
        fileEmailSet.add(resolvedEmail);
        usedEmails.add(resolvedEmail);
      }
    } else if (rawName) {
      emailSource = 'auto';
      const generated = generateAutoEmailFromName(rawName, usedEmails);
      if (!generated) {
        errors.push('Tidak dapat membuat email otomatis dari nama tersebut');
      } else {
        resolvedEmail = generated;
        fileEmailSet.add(resolvedEmail);
        usedEmails.add(resolvedEmail);
      }
    }

    // 6. Tanggal bergabung (opsional -> hari ini)
    let resolvedJoinDate = todayYmd;
    if (rawJoinDate) {
      if (!isValidDateYMD(rawJoinDate)) {
        errors.push(`Tanggal bergabung "${rawJoinDate}" harus berformat YYYY-MM-DD`);
      } else {
        resolvedJoinDate = rawJoinDate;
      }
    }

    // 7. Status aktif (opsional -> aktif)
    let resolvedActive = true;
    if (rawStatus) {
      const s = rawStatus.toLowerCase();
      if (['aktif', 'active', '1', 'true', 'ya'].includes(s)) {
        resolvedActive = true;
      } else if (['nonaktif', 'tidak aktif', 'inactive', '0', 'false', 'tidak'].includes(s)) {
        resolvedActive = false;
      } else {
        errors.push(`Status "${rawStatus}" harus 'aktif' atau 'nonaktif'`);
      }
    }

    parsedRows.push({
      rowNumber: rowNum,
      full_name: rawName,
      email: resolvedEmail,
      email_source: emailSource,
      department: rawDept,
      role: resolvedRole,
      password: resolvedPassword,
      password_source: passwordSource,
      phone: rawPhone || null,
      join_date: resolvedJoinDate,
      is_active: resolvedActive,
      valid: errors.length === 0,
      errors,
    });
  }

  const validCount = parsedRows.filter((r) => r.valid).length;
  const errorCount = parsedRows.length - validCount;
  const isAllValid = parsedRows.length > 0 && errorCount === 0;

  let detail = '';
  if (parsedRows.length === 0) {
    detail = 'File template masih kosong. Isi minimal 1 baris data akun pada sheet Data_Akun.';
  } else if (errorCount > 0) {
    detail = `Upload ditolak: terdapat ${errorCount} baris yang belum komplit atau tidak valid. Lengkapi seluruh baris terlebih dahulu.`;
  }

  return {
    valid: isAllValid,
    detail,
    missingColumns: [],
    defaultPassword: DEFAULT_IMPORT_PASSWORD,
    summary: {
      total: parsedRows.length,
      validCount,
      errorCount,
    },
    rows: parsedRows,
  };
}

module.exports = {
  DEFAULT_IMPORT_PASSWORD,
  buildUserImportTemplateBuffer,
  parseAndValidateUserExcel,
};
