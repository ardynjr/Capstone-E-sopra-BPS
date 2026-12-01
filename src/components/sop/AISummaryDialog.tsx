import { useState, useEffect } from "react";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Copy, RefreshCw, Loader2, MessageSquare, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { FormattedAIText } from "./FormattedAIText";

export interface SummaryTargetSOP {
  id: string;
  code: string;
  title: string;
  department?: string;
}

interface AISummaryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sop: SummaryTargetSOP | null;
  onAskMore?: (sop: SummaryTargetSOP) => void;
}

export function AISummaryDialog({
  open,
  onOpenChange,
  sop,
  onAskMore,
}: AISummaryDialogProps) {
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ cached?: boolean; model?: string; provider?: string }>({});

  const fetchSummary = async (force = false) => {
    if (!sop) return;
    try {
      setLoading(true);
      setError(null);
      const token = AuthService.getToken();
      if (!token) {
        toast.error("Sesi berakhir, silakan login ulang.");
        return;
      }

      const res = await axios.post(
        `${API_URL}/ai/summarize/${sop.id}`,
        { force },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 60000,
        }
      );

      setSummary(res.data.summary || "");
      setMeta({
        cached: res.data.cached,
        model: res.data.model,
        provider: res.data.provider,
      });
    } catch (err: any) {
      const msg =
        err.response?.data?.detail ||
        err.message ||
        "Gagal membuat ringkasan AI.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && sop) {
      setSummary("");
      setError(null);
      fetchSummary(false);
    }
  }, [open, sop?.id]);

  const handleCopy = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary);
      toast.success("Ringkasan disalin ke clipboard");
    } catch {
      toast.error("Gagal menyalin teks");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
            <span className="p-1.5 rounded-lg bg-gradient-to-br from-purple-500 to-blue-600 text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            Ringkasan AI Dokumen SOP
          </DialogTitle>
          {sop && (
            <DialogDescription className="text-left pt-1">
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 mr-2">
                {sop.code}
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {sop.title}
              </span>
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-1 my-2">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                AI sedang membaca dan meringkas isi dokumen SOP...
              </p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm text-red-700 dark:text-red-300">
                <p className="font-semibold">Ringkasan belum dapat dibuat</p>
                <p>{error}</p>
              </div>
            </div>
          ) : summary ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {meta.model && (
                  <Badge variant="secondary" className="text-xs">
                    {meta.provider ? `${meta.provider} • ` : ""}{meta.model}
                  </Badge>
                )}
                {meta.cached !== undefined && (
                  <Badge variant="outline" className="text-xs">
                    {meta.cached ? "Tersimpan (Cache)" : "Baru Dihasilkan"}
                  </Badge>
                )}
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <FormattedAIText text={summary} />
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchSummary(true)}
              disabled={loading || !sop}
              className="gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Ringkas Ulang
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={!summary || loading}
              className="gap-1.5"
            >
              <Copy className="h-3.5 w-3.5" />
              Salin
            </Button>
          </div>

          <div className="flex gap-2">
            {onAskMore && sop && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onAskMore(sop);
                }}
                className="gap-1.5 bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-700 hover:to-purple-700"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Tanya Lanjut di Asisten AI
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Tutup
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
