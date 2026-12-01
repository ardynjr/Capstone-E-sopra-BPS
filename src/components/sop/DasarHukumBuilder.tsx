import { useState, useEffect, useMemo, useCallback } from "react";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import {
  DEFAULT_DASAR_HUKUM_TEMPLATES,
  DasarHukumTemplate,
  formatDasarHukumLines,
  loadLocalCustomTemplates,
  normalizeLawKey,
  parseDasarHukumLines,
  parseTemplateItems,
  saveLocalCustomTemplates,
  stripNumberingPrefix,
} from "@/lib/dasarHukumTemplates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Scale,
  Plus,
  Trash2,
  CheckSquare,
  RotateCcw,
  Sparkles,
  BookOpen,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";

interface DasarHukumBuilderProps {
  value: string;
  onChange: (nextValue: string) => void;
  sopTitleHint?: string;
}

export function DasarHukumBuilder({
  value,
  onChange,
  sopTitleHint,
}: DasarHukumBuilderProps) {
  const currentUser = AuthService.getCurrentUser();
  const isModerator =
    currentUser?.role === "admin" || currentUser?.role === "kepala_bagian";

  const [templates, setTemplates] = useState<DasarHukumTemplate[]>(() => [
    ...DEFAULT_DASAR_HUKUM_TEMPLATES,
    ...loadLocalCustomTemplates(),
  ]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    DEFAULT_DASAR_HUKUM_TEMPLATES[0].id
  );
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  // Tambah poin dasar hukum langsung untuk SOP yang sedang diisi
  const [customLawInput, setCustomLawInput] = useState("");

  // Modal Tambah Template Dasar Hukum per SOP
  const [modalOpen, setModalOpen] = useState(false);
  const [newSopTitle, setNewSopTitle] = useState("");
  const [newLawRows, setNewLawRows] = useState<string[]>(["", ""]);
  const [applyImmediately, setApplyImmediately] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);

  const fetchTemplates = useCallback(async () => {
    try {
      setLoadingTemplates(true);
      const token = AuthService.getToken();
      if (!token) return;
      const res = await axios.get(`${API_URL}/dasar-hukum-templates`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (Array.isArray(res.data) && res.data.length > 0) {
        const remoteList: DasarHukumTemplate[] = res.data.map((t: any) => ({
          id: t.id,
          sop_title: t.sop_title,
          items: parseTemplateItems(t.items, t.id),
          is_default: Boolean(t.is_default),
          created_by: t.created_by || null,
          creator: t.creator || null,
        }));
        const localOnly = loadLocalCustomTemplates().filter(
          (loc) => !remoteList.some((r) => r.id === loc.id)
        );
        setTemplates([...remoteList, ...localOnly]);
      }
    } catch {
      // Fallback ke default + localStorage jika endpoint belum tersedia
      setTemplates([...DEFAULT_DASAR_HUKUM_TEMPLATES, ...loadLocalCustomTemplates()]);
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  // Auto-pilih template jika judul SOP yang diketik user cocok dengan salah satu template
  useEffect(() => {
    if (!sopTitleHint || !sopTitleHint.trim()) return;
    const hint = sopTitleHint.trim().toLowerCase();
    const match = templates.find(
      (t) =>
        hint.includes(t.sop_title.toLowerCase()) ||
        t.sop_title.toLowerCase().includes(hint)
    );
    if (match) {
      setSelectedTemplateId(match.id);
    }
  }, [sopTitleHint, templates]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || templates[0] || null,
    [templates, selectedTemplateId]
  );

  const selectedLines = useMemo(() => parseDasarHukumLines(value), [value]);
  const selectedKeySet = useMemo(
    () => new Set(selectedLines.map((line) => normalizeLawKey(line))),
    [selectedLines]
  );

  const toggleLawItem = (lawText: string, checked: boolean) => {
    const clean = stripNumberingPrefix(lawText);
    const key = normalizeLawKey(clean);
    if (checked) {
      if (selectedKeySet.has(key)) return;
      const next = [...selectedLines, clean];
      onChange(formatDasarHukumLines(next));
    } else {
      const next = selectedLines.filter((line) => normalizeLawKey(line) !== key);
      onChange(formatDasarHukumLines(next));
    }
  };

  const handleSelectAllFromTemplate = () => {
    if (!activeTemplate) return;
    const merged = [...selectedLines, ...activeTemplate.items];
    onChange(formatDasarHukumLines(merged));
    toast.success(`Semua dasar hukum dari "${activeTemplate.sop_title}" dicentang`);
  };

  const handleClearTemplateItems = () => {
    if (!activeTemplate) return;
    const tplKeys = new Set(activeTemplate.items.map((i) => normalizeLawKey(i)));
    const remaining = selectedLines.filter(
      (line) => !tplKeys.has(normalizeLawKey(line))
    );
    onChange(formatDasarHukumLines(remaining));
  };

  const handleAddInlineLaw = () => {
    const clean = stripNumberingPrefix(customLawInput);
    if (!clean) {
      toast.error("Masukkan teks dasar hukum terlebih dahulu.");
      return;
    }
    if (selectedKeySet.has(normalizeLawKey(clean))) {
      toast.info("Dasar hukum tersebut sudah ada dalam daftar.");
      return;
    }
    const next = [...selectedLines, clean];
    onChange(formatDasarHukumLines(next));
    setCustomLawInput("");
    toast.success("Dasar hukum ditambahkan ke SOP ini");
  };

  const handleOpenAddModal = () => {
    setNewSopTitle(sopTitleHint?.trim() || "");
    setNewLawRows(["", ""]);
    setApplyImmediately(true);
    setModalOpen(true);
  };

  const handleSaveNewTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newSopTitle.trim();
    const cleanItems = newLawRows
      .map((row) => stripNumberingPrefix(row))
      .filter(Boolean);

    if (cleanTitle.length < 2) {
      toast.error("Judul SOP wajib diisi.");
      return;
    }
    if (cleanItems.length === 0) {
      toast.error("Isi minimal 1 dasar hukum.");
      return;
    }

    setSavingTemplate(true);
    try {
      const token = AuthService.getToken();
      let createdTemplate: DasarHukumTemplate | null = null;

      if (token) {
        try {
          const res = await axios.post(
            `${API_URL}/dasar-hukum-templates`,
            { sop_title: cleanTitle, items: cleanItems },
            { headers: { Authorization: `Bearer ${token}` } }
          );
          createdTemplate = {
            id: res.data.id,
            sop_title: res.data.sop_title,
            items: parseTemplateItems(res.data.items).length > 0
              ? parseTemplateItems(res.data.items)
              : cleanItems,
            is_default: false,
            created_by: res.data.created_by || currentUser?.id || null,
            creator: res.data.creator || null,
          };
        } catch {
          // Fallback simpan lokal jika backend belum restart
        }
      }

      if (!createdTemplate) {
        createdTemplate = {
          id: `local-${Date.now()}`,
          sop_title: cleanTitle,
          items: cleanItems,
          is_default: false,
          created_by: currentUser?.id || null,
        };
        const updatedLocal = [...loadLocalCustomTemplates(), createdTemplate];
        saveLocalCustomTemplates(updatedLocal);
      }

      setTemplates((prev) => [...prev, createdTemplate!]);
      setSelectedTemplateId(createdTemplate.id);

      if (applyImmediately) {
        onChange(formatDasarHukumLines([...selectedLines, ...createdTemplate.items]));
      }

      setModalOpen(false);
      toast.success(`Template dasar hukum "${cleanTitle}" berhasil ditambahkan!`);
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (tpl: DasarHukumTemplate) => {
    if (tpl.is_default) return;
    try {
      const token = AuthService.getToken();
      if (token && !tpl.id.startsWith("local-")) {
        await axios.delete(`${API_URL}/dasar-hukum-templates/${tpl.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      const nextLocal = loadLocalCustomTemplates().filter((t) => t.id !== tpl.id);
      saveLocalCustomTemplates(nextLocal);
      const nextList = templates.filter((t) => t.id !== tpl.id);
      setTemplates(nextList);
      if (selectedTemplateId === tpl.id) {
        setSelectedTemplateId(nextList[0]?.id || "");
      }
      toast.success(`Template "${tpl.sop_title}" dihapus`);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menghapus template.");
    }
  };

  const canDeleteActive =
    activeTemplate &&
    !activeTemplate.is_default &&
    (activeTemplate.created_by === currentUser?.id || isModerator);

  return (
    <div className="rounded-xl border-2 border-amber-400/80 dark:border-amber-500/60 bg-gradient-to-br from-amber-50/90 via-white to-purple-50/70 dark:from-amber-950/30 dark:via-slate-900/95 dark:to-purple-950/25 p-4 shadow-md ring-1 ring-amber-300/40 dark:ring-amber-500/20 space-y-4">
      {/* Header Highlight Dasar Hukum */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-amber-200/80 dark:border-amber-800/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-sm shrink-0">
            <Scale className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Label
                htmlFor="dasarHukum"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                Dasar Hukum
              </Label>
              <Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/50 hover:bg-amber-500/20 text-[10px] font-semibold gap-1">
                <Sparkles className="h-3 w-3" />
                Highlight COP
              </Badge>
              {selectedLines.length > 0 && (
                <Badge variant="secondary" className="text-[11px]">
                  {selectedLines.length} poin terpilih
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Pilih template SOP, centang dasar hukum yang dibutuhkan, atau tambah dasar hukum per SOP.
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={handleOpenAddModal}
          className="h-8 px-3 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white shadow-sm text-xs font-semibold gap-1.5 shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah Dasar Hukum
        </Button>
      </div>

      {/* Pilihan Template Dasar Hukum per SOP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Pilih Template Dasar Hukum (Per Jenis SOP)
              </Label>
              <Select
                value={selectedTemplateId}
                onValueChange={setSelectedTemplateId}
              >
                <SelectTrigger className="h-9 text-xs sm:text-sm bg-white dark:bg-slate-900 border-amber-300/80 dark:border-amber-700/70">
                  <SelectValue placeholder="Pilih template SOP..." />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((tpl) => (
                    <SelectItem key={tpl.id} value={tpl.id}>
                      {tpl.sop_title} ({tpl.items.length} hukum)
                      {!tpl.is_default ? " • Custom" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSelectAllFromTemplate}
                disabled={!activeTemplate || activeTemplate.items.length === 0}
                className="h-9 px-2.5 text-xs bg-white dark:bg-slate-900 gap-1"
                title="Centang semua dasar hukum dari template ini"
              >
                <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
                Centang Semua
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearTemplateItems}
                disabled={!activeTemplate}
                className="h-9 px-2.5 text-xs bg-white dark:bg-slate-900 gap-1"
                title="Hapus centang item template ini"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                Reset
              </Button>
              {canDeleteActive && activeTemplate && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDeleteTemplate(activeTemplate)}
                  className="h-9 px-2.5 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  title="Hapus template custom ini"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>

          {/* Checklist Dasar Hukum dari Template Terpilih */}
          <div className="rounded-lg border border-amber-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 p-3 space-y-2 max-h-64 overflow-y-auto">
            {loadingTemplates && templates.length === 0 ? (
              <div className="flex items-center justify-center py-6 text-xs text-slate-400 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat template...
              </div>
            ) : !activeTemplate ? (
              <p className="text-xs text-slate-500 text-center py-4">
                Pilih template SOP di atas untuk mencentang dasar hukum.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                    {activeTemplate.sop_title}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Centang yang dibutuhkan
                  </span>
                </div>

                {activeTemplate.items.map((item, idx) => {
                  const checked = selectedKeySet.has(normalizeLawKey(item));
                  const checkboxId = `dh-check-${activeTemplate.id}-${idx}`;
                  return (
                    <label
                      key={checkboxId}
                      htmlFor={checkboxId}
                      className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? "bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700"
                          : "bg-slate-50/50 dark:bg-slate-800/40 border-transparent hover:bg-slate-100/70 dark:hover:bg-slate-800"
                      }`}
                    >
                      <Checkbox
                        id={checkboxId}
                        checked={checked}
                        onCheckedChange={(val) => toggleLawItem(item, Boolean(val))}
                        className="mt-0.5 shrink-0"
                      />
                      <span className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                        <span className="font-semibold text-amber-700 dark:text-amber-400 mr-1">
                          {idx + 1}.
                        </span>
                        {item}
                      </span>
                    </label>
                  );
                })}
              </>
            )}
          </div>

          {/* Tambah 1 Dasar Hukum Khusus untuk SOP Ini */}
          <div className="flex items-center gap-2">
            <Input
              value={customLawInput}
              onChange={(e) => setCustomLawInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddInlineLaw();
                }
              }}
              placeholder="Tambah poin dasar hukum tambahan khusus untuk SOP ini..."
              className="h-8 text-xs bg-white dark:bg-slate-900"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddInlineLaw}
              className="h-8 px-3 text-xs shrink-0 gap-1 bg-white dark:bg-slate-900"
            >
              <Plus className="h-3.5 w-3.5 text-amber-600" />
              Tambah Poin
            </Button>
          </div>
        </div>

        {/* Hasil Dasar Hukum Terpilih (Dapat Diedit Manual) */}
        <div className="lg:col-span-5 flex flex-col space-y-1.5">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="dasarHukum"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Hasil Dasar Hukum SOP (Tercetak di COP PDF)
            </Label>
            {value.trim() && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="text-[11px] text-red-600 hover:underline flex items-center gap-0.5"
              >
                <X className="h-3 w-3" />
                Kosongkan
              </button>
            )}
          </div>
          <Textarea
            id="dasarHukum"
            rows={8}
            placeholder="Centang dasar hukum di sebelah kiri atau tulis manual di sini..."
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 min-h-[190px] text-xs leading-relaxed bg-white dark:bg-slate-900 border-amber-300/80 dark:border-amber-700/70"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Format bernomor otomatis (`1.`, `2.`, `3.`, dst.) dan masih bisa Anda sunting langsung.
          </p>
        </div>
      </div>

      {/* Modal Tambah Dasar Hukum Per SOP */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Scale className="h-4 w-4 text-amber-600" />
              Tambah Template Dasar Hukum Per SOP
            </DialogTitle>
            <DialogDescription className="text-xs">
              Simpan daftar dasar hukum berdasarkan judul SOP agar dapat dipilih dan dicentang kembali kapan saja.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveNewTemplate} className="space-y-4 overflow-y-auto pr-1 flex-1">
            <div className="space-y-1.5">
              <Label htmlFor="new-sop-title" className="text-xs font-semibold">
                Masukkan Judul SOP *
              </Label>
              <Input
                id="new-sop-title"
                value={newSopTitle}
                onChange={(e) => setNewSopTitle(e.target.value)}
                placeholder="Contoh: SOP Sensus Ekonomi 2026 / SOP Survei Industri"
                required
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Daftar Dasar Hukum *
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setNewLawRows((prev) => [...prev, ""])}
                  className="h-7 px-2.5 text-xs gap-1"
                >
                  <Plus className="h-3.5 w-3.5 text-amber-600" />
                  Tambah Dasar Hukum ({newLawRows.length + 1})
                </Button>
              </div>

              <div className="space-y-2">
                {newLawRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 w-6 text-right shrink-0">
                      {idx + 1}.
                    </span>
                    <Input
                      value={row}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewLawRows((prev) =>
                          prev.map((item, i) => (i === idx ? val : item))
                        );
                      }}
                      placeholder={`Masukkan dasar hukum ${idx + 1}...`}
                      className="text-xs"
                    />
                    {newLawRows.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setNewLawRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="h-8 w-8 p-0 text-slate-400 hover:text-red-600 shrink-0"
                        title="Hapus baris ini"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <Checkbox
                checked={applyImmediately}
                onCheckedChange={(val) => setApplyImmediately(Boolean(val))}
              />
              <span>Langsung centang & terapkan ke SOP yang sedang dibuat/diedit</span>
            </label>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={savingTemplate}
                className="bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white"
              >
                {savingTemplate && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Simpan Dasar Hukum
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
