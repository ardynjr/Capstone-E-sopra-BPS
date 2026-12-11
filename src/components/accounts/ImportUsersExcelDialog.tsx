import { useState, useRef } from "react";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import { getRoleLabel } from "@/components/forum/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";

export interface PreviewImportRow {
  rowNumber: number;
  full_name: string;
  email: string;
  email_source: "auto" | "manual";
  department: string;
  role: string;
  password_source: "default" | "custom";
  password_preview: string;
  phone: string | null;
  join_date: string;
  is_active: boolean;
  valid: boolean;
  errors: string[];
}

export interface PreviewImportResult {
  valid: boolean;
  detail: string;
  missingColumns: string[];
  defaultPassword: string;
  summary: {
    total: number;
    validCount: number;
    errorCount: number;
  };
  rows: PreviewImportRow[];
}

interface ImportUsersExcelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (createdUsers: any[]) => void;
}

export function ImportUsersExcelDialog({
  open,
  onOpenChange,
  onImported,
}: ImportUsersExcelDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<PreviewImportResult | null>(null);

  const resetState = () => {
    setSelectedFile(null);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  };

  const handleDownloadTemplate = async () => {
    const token = AuthService.getToken();
    if (!token) return;
    try {
      setDownloadingTemplate(true);
      const response = await fetch(`${API_URL}/users/import-template`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || "Gagal mengunduh template Excel.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "template_import_akun_esopra.xlsx";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Template Excel berhasil diunduh.");
    } catch (err: any) {
      toast.error(err.message || "Gagal mengunduh template.");
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      toast.error("Format file harus .xlsx sesuai template resmi E-SOPRA.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 5MB.");
      return;
    }

    setSelectedFile(file);
    setPreview(null);

    const token = AuthService.getToken();
    if (!token) return;

    try {
      setValidating(true);
      const formData = new FormData();
      formData.append("file", file);

      const res = await axios.post(`${API_URL}/users/import/preview`, formData, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setPreview(res.data);

      if (res.data?.valid) {
        toast.success(
          `Validasi lolos: ${res.data.summary.total} baris siap diimpor.`
        );
      } else if (res.data?.detail) {
        toast.error(res.data.detail);
      }
    } catch (err: any) {
      const msg = err.response?.data?.detail || "Gagal membaca file Excel.";
      toast.error(msg);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setValidating(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!selectedFile || !preview?.valid) return;
    const token = AuthService.getToken();
    if (!token) return;

    try {
      setImporting(true);
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await axios.post(`${API_URL}/users/import`, formData, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const created = Array.isArray(res.data?.users) ? res.data.users : [];
      toast.success(res.data?.message || `${created.length} akun berhasil diimpor.`);
      onImported(created);
      handleClose(false);
    } catch (err: any) {
      const errData = err.response?.data;
      if (errData?.validation) {
        setPreview(errData.validation);
      }
      toast.error(errData?.detail || "Gagal mengimpor akun dari Excel.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            Import Akun Massal via Excel (.xlsx)
          </DialogTitle>
          <DialogDescription className="text-xs">
            Unduh template resmi, isi daftar anggota, lalu unggah kembali. Sistem akan memvalidasi seluruh baris sebelum menyimpan.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
          {/* Panduan & Tombol Download Template */}
          <div className="rounded-xl border border-blue-200/80 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
              <p className="font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                Aturan Pengisian Template Resmi:
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                <li>
                  <b>Wajib diisi:</b> <code>nama_lengkap</code> dan <code>tim_bagian</code>.
                </li>
                <li>
                  <b>Email otomatis:</b> jika kolom <code>email</code> dikosongkan, otomatis dibuat <code>nama.pegawai@bps-surabaya.go.id</code> (atau isi manual).
                </li>
                <li>
                  <b>Password bawaan:</b> jika kolom <code>password</code> dikosongkan otomatis memakai <code>Sby123456</code>, atau isi langsung di template untuk menggantinya (min. 6 karakter).
                </li>
                <li>
                  <b>Validasi ketat:</b> jika ada kolom template yang hilang atau 1 baris saja tidak komplit/salah, seluruh file ditolak.
                </li>
              </ul>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadTemplate}
              disabled={downloadingTemplate}
              className="shrink-0 bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 gap-1.5"
            >
              {downloadingTemplate ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download Template (.xlsx)
            </Button>
          </div>

          {/* Area Upload File */}
          <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-4 text-center bg-slate-50/60 dark:bg-slate-800/30">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
            />

            {selectedFile ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-left">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 shrink-0">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={validating || importing}
                    className="h-8 text-xs"
                  >
                    Ganti File
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetState}
                    disabled={validating || importing}
                    className="h-8 w-8 p-0 text-slate-400 hover:text-red-600"
                    title="Hapus pilihan"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 py-2">
                <Upload className="h-7 w-7 mx-auto text-slate-400" />
                <div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Pilih file Excel (.xlsx) yang sudah diisi sesuai template
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Maksimal 5 MB • Hanya format .xlsx
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 text-xs gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Pilih File Excel
                </Button>
              </div>
            )}
          </div>

          {validating && (
            <div className="flex items-center justify-center py-6 text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              Memeriksa kelengkapan template & validasi tiap baris...
            </div>
          )}

          {/* Hasil Preview & Validasi */}
          {preview && !validating && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-xs">
                    Total Baris: {preview.summary.total}
                  </Badge>
                  <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 text-xs">
                    Valid: {preview.summary.validCount}
                  </Badge>
                  {preview.summary.errorCount > 0 && (
                    <Badge variant="destructive" className="text-xs">
                      Tidak Komplit / Error: {preview.summary.errorCount}
                    </Badge>
                  )}
                </div>
              </div>

              {!preview.valid && (
                <Alert variant="destructive" className="py-2.5">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription className="text-xs font-medium">
                    {preview.detail ||
                      "Template belum komplit. Lengkapi seluruh baris terlebih dahulu sebelum mengimpor."}
                  </AlertDescription>
                </Alert>
              )}

              {preview.rows.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto max-h-64">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-slate-50 dark:bg-slate-800/70">
                        <TableHead className="text-[11px] font-bold w-14">Baris</TableHead>
                        <TableHead className="text-[11px] font-bold">Nama Lengkap</TableHead>
                        <TableHead className="text-[11px] font-bold">Email</TableHead>
                        <TableHead className="text-[11px] font-bold">Tim / Bagian</TableHead>
                        <TableHead className="text-[11px] font-bold">Role</TableHead>
                        <TableHead className="text-[11px] font-bold">Password</TableHead>
                        <TableHead className="text-[11px] font-bold">Validasi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.rows.map((row) => (
                        <TableRow
                          key={row.rowNumber}
                          className={
                            row.valid
                              ? ""
                              : "bg-red-50/70 dark:bg-red-950/25"
                          }
                        >
                          <TableCell className="text-xs font-mono text-slate-500">
                            #{row.rowNumber}
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {row.full_name || (
                              <span className="text-red-500 italic">(kosong)</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="flex items-center gap-1 flex-wrap">
                              <span>{row.email || "-"}</span>
                              {row.email && row.email_source === "auto" && (
                                <Badge variant="secondary" className="text-[9px] px-1 py-0">
                                  Otomatis
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {row.department || (
                              <span className="text-red-500 italic">(kosong)</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            {getRoleLabel(row.role)}
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {row.password_preview}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs min-w-[180px]">
                            {row.valid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Siap
                              </span>
                            ) : (
                              <div className="flex items-start gap-1 text-red-600 dark:text-red-400 text-[11px]">
                                <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                <span>{row.errors.join("; ")}</span>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleClose(false)}
            disabled={importing}
          >
            Tutup
          </Button>
          <Button
            type="button"
            disabled={!preview?.valid || importing || validating}
            onClick={handleConfirmImport}
            className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white gap-1.5"
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            Import {preview?.valid ? `${preview.summary.validCount} Akun` : "Akun"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
