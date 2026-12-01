import { useState, useEffect } from "react";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, Search, Loader2, Check } from "lucide-react";
import { ForumSOPRef, getTeamStyle } from "./types";

interface SOPPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedSopId?: string | null;
  onSelect: (sop: ForumSOPRef) => void;
}

export function SOPPickerDialog({
  open,
  onOpenChange,
  selectedSopId,
  onSelect,
}: SOPPickerDialogProps) {
  const [query, setQuery] = useState("");
  const [sops, setSops] = useState<ForumSOPRef[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const token = AuthService.getToken();
        if (!token) return;
        const res = await axios.get(`${API_URL}/forum/sops`, {
          params: query.trim() ? { q: query.trim() } : {},
          headers: { Authorization: `Bearer ${token}` },
        });
        if (active) {
          setSops(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        console.error("Failed to fetch SOP list for forum:", err);
      } finally {
        if (active) setLoading(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <FileText className="h-4 w-4 text-blue-600" />
            Tautkan Dokumen SOP
          </DialogTitle>
          <DialogDescription className="text-xs">
            Pilih dokumen SOP untuk dilampirkan dan dibahas bersama anggota di pesan ini.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kode SOP, judul, atau tim..."
            className="pl-9 h-9 text-sm"
            autoFocus
          />
        </div>

        <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat daftar SOP...
            </div>
          ) : sops.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500">
              Tidak ada dokumen SOP yang cocok.
            </div>
          ) : (
            sops.map((sop) => {
              const teamStyle = getTeamStyle(sop.department);
              const isSelected = sop.id === selectedSopId;
              return (
                <Button
                  key={sop.id}
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    onSelect(sop);
                    onOpenChange(false);
                  }}
                  className={`w-full h-auto justify-between items-start text-left p-2.5 rounded-lg border transition-colors ${
                    isSelected
                      ? "bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800"
                      : "border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {sop.code}
                      </Badge>
                      {sop.department && (
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            teamStyle
                              ? `${teamStyle.bgColor} ${teamStyle.textColor} ${teamStyle.borderColor}`
                              : ""
                          }`}
                        >
                          {sop.department}
                        </Badge>
                      )}
                      <Badge variant="secondary" className="text-[10px] capitalize">
                        {sop.status}
                      </Badge>
                    </div>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-normal break-words">
                      {sop.title}
                    </p>
                  </div>
                  {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0 ml-2 mt-1" />}
                </Button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
