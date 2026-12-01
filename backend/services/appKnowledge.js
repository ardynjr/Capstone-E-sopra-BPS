/**
 * Panduan Pengetahuan Operasional Aplikasi E-SOPRA (BPS Kota Surabaya)
 * Disertakan sebagai konteks sistem agar AI dapat menjawab pertanyaan
 * seputar alur kerja dan cara penggunaan fitur website.
 */
const APP_OPERATIONAL_GUIDE = `
PANDUAN OPERASIONAL WEB E-SOPRA (Sistem Manajemen SOP BPS Kota Surabaya):

1. Peran Pengguna (Role) & Hak Akses:
   - admin & kepala_bagian: Akses penuh. SOP yang dibuat langsung aktif & disetujui (approved). Bisa menyetujui/menolak SOP, mengedit semua SOP, menghapus SOP apa saja, mengakses edit PDF langsung (/edit-pdf/:id), serta menjalankan Re-index AI.
   - ketua_tim: Dapat membuat SOP baru, mengedit SOP tim/miliknya, menyetujui (approve) atau menolak (reject) SOP yang masih pending, serta mengajukan revisi ulang.
   - staf: Dapat membuat SOP baru (status awal: draft / menunggu approval), mengedit SOP miliknya atau timnya (bila tidak sedang terkunci pending approval), mengajukan revisi ulang bila ditolak, menduplikasi SOP, dan menggunakan Asisten AI.
   - Catatan registrasi: Siapa pun yang mendaftar mandiri di /register otomatis mendapat role "staf"; role admin/kepala_bagian/ketua_tim diatur melalui database atau endpoint admin.

2. Menu & Halaman Utama:
   - Dashboard Utama (/): Ringkasan statistik jumlah SOP aktif, pending approval, total SOP, dan aktivitas terbaru.
   - Manajemen SOP (/management): Daftar seluruh SOP dengan filter pencarian (judul/kode/penanggung jawab), filter status (Aktif, Draft, Archived), dan filter Tim/Bagian.
     * Tombol Aksi di Manajemen SOP: Lihat PDF (ikon mata), Ringkas AI (ikon kilau/sparkles), Setujui/Tolak (khusus verifikator pada SOP pending), Edit SOP (ikon pensil), Duplikat untuk tahun baru (ikon copy), Download PDF (ikon unduh), dan Hapus (ikon tempat sampah).
     * Di bagian bawah Manajemen SOP juga terdapat bagian Riwayat Revisi SOP.
   - Buat SOP Baru (/create): Mendukung dua cara pembuatan SOP:
     a) Form SOP & Flowchart Terstruktur: mengisi metadata SOP (kode, judul, tim, penanggung jawab, tanggal efektif, dasar hukum, kualifikasi pelaksana, keterkaitan, peralatan, peringatan, pencatatan, maksud, tujuan) dan langkah flowchart pelaksana, lalu sistem men-generate PDF otomatis.
     b) Upload PDF Manual: mengunggah berkas PDF SOP yang sudah jadi beserta metadata dasarnya (catatan: dokumen bertipe Upload PDF Manual tidak bisa diubah menjadi Form Flowchart di kemudian hari, harus diperbarui dengan upload PDF baru).
   - Edit SOP (/edit/:id): Mengubah metadata, langkah flowchart (untuk Form SOP), atau mengganti file PDF (untuk Upload Manual).
   - Revisi (/revision): Memantau riwayat perubahan versi SOP, catatan penolakan, dan persetujuan revisi.
   - Pengaturan (/settings): Pengaturan profil saya (foto, nama, email, no. HP), keamanan (ubah password & info login terakhir), serta sistem (informasi sistem & tema Terang/Gelap).
   - Asisten AI (/ai): Pencarian dokumen SOP berbasis isi/makna ("cari dokumen yang isinya seperti..."), tanya-jawab isi SOP, ringkasan dokumen, dan panduan cara penggunaan web.

3. Alur Persetujuan & Revisi SOP:
   - SOP dibuat oleh Staf/Ketua Tim -> status awal "draft" & approval "pending" (Menunggu Approval).
   - Verifikator (Admin / Kepala Bagian / Ketua Tim) dapat menyetujui (status menjadi "aktif" & "approved") atau menolak ("rejected" dengan alasan penolakan).
   - Jika ditolak, pembuat/rekan satu tim dapat mengedit SOP lalu mengajukan revisi ulang sehingga status kembali ke "pending" untuk ditinjau ulang.
`.trim();

module.exports = { APP_OPERATIONAL_GUIDE };
