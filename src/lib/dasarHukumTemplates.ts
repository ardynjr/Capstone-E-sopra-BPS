export interface DasarHukumTemplate {
  id: string;
  sop_title: string;
  items: string[];
  is_default?: boolean;
  created_by?: string | null;
  creator?: {
    id: string;
    full_name: string;
    department?: string | null;
  } | null;
}

export const DEFAULT_DASAR_HUKUM_TEMPLATES: DasarHukumTemplate[] = [
  {
    id: "default-permintaan-data",
    sop_title: "PERMINTAAN DATA",
    is_default: true,
    items: [
      "Undang-Undang Nomor 14 Tahun 2008 Tentang Keterbukaan Informasi Publik",
      "Peraturan Pemerintah Nomor 61 Tahun 2010 Tentang Pelaksanaan Undang-Undang Nomor 14 Tahun 2008 Tentang Keterbukaan Informasi Publik",
      "Peraturan Presiden Nomor 95 Tahun 2018 Tentang Sistem Pemerintah Berbasis Elektronik",
      "Peraturan Presiden Nomor 39 Tahun 2019 Tentang Satu Data Indonesia",
    ],
  },
  {
    id: "default-ground-check",
    sop_title: "SOP GROUND CHECK",
    is_default: true,
    items: [
      "Undang-Undang Nomor 16 Tahun 1997 Tentang Statistik",
      "Keputusan Presiden Nomor 86 Tahun 2007 Tentang Badan Pusat Statistik",
      "Peraturan Kepala Badan Pusat Statistik Nomor 7 Tahun 2008 Tentang Organisasi dan Tata Kerja Badan Pusat Statistik",
      "Keputusan Kepala Badan Pusat Statistik Nomor 121 Tahun 2001 Tentang Organisasi Dan Tata Kerja Perwakilan BPS Di Daerah",
      "Keputusan Kepala BPS Nomor 003 Tahun 2002 Tentang Uraian Tugas Bagian, Bidang, Subbagian, dan Seksi Perwakilan BPS di Daerah",
    ],
  },
  {
    id: "default-spak",
    sop_title: "SURVEI PERILAKU ANTI KORUPSI",
    is_default: true,
    items: [
      "Undang-Undang Nomor 16 Tahun 1997 Tentang Statistik",
      "Keputusan Presiden Nomor 86 Tahun 2007 Tentang Badan Pusat Statistik",
      "Peraturan Kepala Badan Pusat Statistik Nomor 7 Tahun 2008 Tentang Organisasi dan Tata Kerja Badan Pusat Statistik",
      "Keputusan Kepala Badan Pusat Statistik Nomor 121 Tahun 2001 Tentang Organisasi Dan Tata Kerja Perwakilan BPS Di Daerah",
      "Keputusan Kepala BPS Nomor 003 Tahun 2002 Tentang Uraian Tugas Bagian, Bidang, Subbagian, dan Seksi Perwakilan BPS di Daerah",
    ],
  },
  {
    id: "default-podes",
    sop_title: "SOP Pendataan Potensi Desa (Podes)",
    is_default: true,
    items: [
      "Undang-Undang Nomor 16 Tahun 1997 Tentang Statistik",
      "Keputusan Presiden Nomor 86 Tahun 2007 Tentang Badan Pusat Statistik",
      "Peraturan Kepala Badan Pusat Statistik Nomor 7 Tahun 2008 Tentang Organisasi dan Tata Kerja Badan Pusat Statistik",
    ],
  },
];

const LOCAL_STORAGE_KEY = "esopra_custom_dasar_hukum_templates";

export function parseTemplateItems(raw: unknown, fallbackId?: string): string[] {
  let current: unknown = raw;
  for (let i = 0; i < 2; i++) {
    if (typeof current === "string") {
      try {
        current = JSON.parse(current);
      } catch {
        break;
      }
    }
  }
  if (Array.isArray(current)) {
    const parsed = current.map((item) => String(item || "").trim()).filter(Boolean);
    if (parsed.length > 0) return parsed;
  }
  if (fallbackId) {
    const def = DEFAULT_DASAR_HUKUM_TEMPLATES.find((t) => t.id === fallbackId);
    if (def) return [...def.items];
  }
  return [];
}

export function loadLocalCustomTemplates(): DasarHukumTemplate[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomTemplates(templates: DasarHukumTemplate[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(templates));
  } catch {
    // Abaikan jika storage penuh
  }
}

export function stripNumberingPrefix(text: string): string {
  return String(text || "")
    .replace(/^\s*\d+[\.\)]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeLawKey(text: string): string {
  return stripNumberingPrefix(text).toLowerCase();
}

export function parseDasarHukumLines(value: string): string[] {
  if (!value || !value.trim()) return [];
  return value
    .split(/\r?\n/)
    .map((line) => stripNumberingPrefix(line))
    .filter((line) => line.length > 0 && line !== "-");
}

export function formatDasarHukumLines(items: string[]): string {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of items) {
    const clean = stripNumberingPrefix(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  return unique.map((item, index) => `${index + 1}. ${item}`).join("\n");
}
