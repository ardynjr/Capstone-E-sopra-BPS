import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import { getPageCache, setPageCache } from "@/lib/pageCache";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import { useSidebarLayout } from "@/context/SidebarContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sparkles,
  Send,
  Loader2,
  FileText,
  Eye,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Bot,
  User as UserIcon,
  Search,
  Maximize2,
  Minimize2,
  MessagesSquare,
  Copy,
  ArrowDown,
  Plus,
  History,
  Pencil,
  Check,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { toast } from "sonner";
import { FormattedAIText } from "@/components/sop/FormattedAIText";
import { AISummaryDialog, SummaryTargetSOP } from "@/components/sop/AISummaryDialog";

interface SourceSOP {
  id: string;
  code: string;
  title: string;
  department: string;
  status: string;
  approval_status: string;
  is_manual: boolean;
  has_pdf: boolean;
  score: number;
  snippet: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceSOP[];
  model?: string;
  provider?: string;
  timestamp: Date;
}

interface ChatSessionItem {
  id: string;
  title: string;
  focused_sop_id?: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}

interface AIStatus {
  configured: boolean;
  provider: string;
  model: string;
  embeddingEnabled: boolean;
  totalSops: number;
  indexedCount: number;
}

const QUICK_PROMPTS = [
  "Carikan dokumen SOP yang membahas pengumpulan atau pengolahan data",
  "SOP apa saja yang saat ini tersedia di sistem?",
  "Bagaimana langkah-langkah mengajukan revisi SOP jika ditolak?",
  "Jelaskan perbedaan hak akses Staf, Ketua Tim, dan Admin di web ini",
];

function formatSessionTime(dateStr: string) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

export default function AIAssistant() {
  const { collapsed } = useSidebarLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedSopId = searchParams.get("sopId");
  const urlSessionId = searchParams.get("session");

  const currentUser = AuthService.getCurrentUser();
  const isAdmin =
    currentUser?.role === "admin" || currentUser?.role === "kepala_bagian";
  const lastSessionStorageKey = `esopra_ai_last_session_${currentUser?.id || "anon"}`;

  const cachedStatus = getPageCache<AIStatus>("ai_status");
  const cachedSessions = getPageCache<ChatSessionItem[]>("ai_sessions");
  const initialSessionId = (() => {
    if (focusedSopId || !cachedSessions || cachedSessions.length === 0) return null;
    const preferredId = urlSessionId || localStorage.getItem(lastSessionStorageKey);
    if (preferredId && cachedSessions.some((s) => s.id === preferredId)) return preferredId;
    return null;
  })();
  const initialMsgs = initialSessionId
    ? getPageCache<ChatMessage[]>(`ai_msgs_${initialSessionId}`) || []
    : [];

  const [status, setStatus] = useState<AIStatus | null>(() => cachedStatus);
  const [sessions, setSessions] = useState<ChatSessionItem[]>(() => cachedSessions || []);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(initialSessionId);
  const [loadingSessions, setLoadingSessions] = useState(() => !cachedSessions);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>(initialMsgs);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [reindexing, setReindexing] = useState(false);

  const [showHistoryPanel, setShowHistoryPanel] = useState(true);
  const [sessionFilter, setSessionFilter] = useState("");
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [allChatsOpen, setAllChatsOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState("");
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryTarget, setSummaryTarget] = useState<SummaryTargetSOP | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const getAuthHeaders = () => {
    const token = AuthService.getToken();
    return token ? { Authorization: `Bearer ${token}` } : null;
  };

  const fetchStatus = async () => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.get(`${API_URL}/ai/status`, { headers });
      setStatus(res.data);
      setPageCache("ai_status", res.data);
    } catch (err) {
      console.error("Failed to fetch AI status:", err);
    }
  };

  const loadSessionMessages = async (sessionId: string, syncUrl = true) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      const cached = getPageCache<ChatMessage[]>(`ai_msgs_${sessionId}`);
      if (cached) {
        setActiveSessionId(sessionId);
        setMessages(cached);
      } else {
        setLoadingMessages(true);
      }
      const res = await axios.get(`${API_URL}/ai/sessions/${sessionId}`, { headers });
      const rawMessages = Array.isArray(res.data?.messages) ? res.data.messages : [];
      const mapped: ChatMessage[] = rawMessages.map((m: any) => ({
        id: m.id,
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
        sources: Array.isArray(m.sources) ? m.sources : undefined,
        model: m.model || undefined,
        provider: m.provider || undefined,
        timestamp: new Date(m.created_at || Date.now()),
      }));
      setActiveSessionId(sessionId);
      setMessages(mapped);
      setPageCache(`ai_msgs_${sessionId}`, mapped);
      localStorage.setItem(lastSessionStorageKey, sessionId);
      if (syncUrl) {
        setSearchParams({ session: sessionId }, { replace: true });
      }
    } catch (err: any) {
      if (err.response?.status === 404) {
        localStorage.removeItem(lastSessionStorageKey);
        setActiveSessionId(null);
        setMessages([]);
      } else {
        toast.error(err.response?.data?.detail || "Gagal memuat riwayat sesi chat.");
      }
    } finally {
      setLoadingMessages(false);
    }
  };

  const fetchSessions = async (autoRestore = false) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) {
        setLoadingSessions(false);
        return;
      }
      const res = await axios.get(`${API_URL}/ai/sessions`, { headers });
      const list: ChatSessionItem[] = Array.isArray(res.data) ? res.data : [];
      setSessions(list);
      setPageCache("ai_sessions", list);

      if (autoRestore && !focusedSopId) {
        const preferredId =
          urlSessionId || localStorage.getItem(lastSessionStorageKey);
        if (preferredId && list.some((s) => s.id === preferredId)) {
          await loadSessionMessages(preferredId, false);
        }
      }
    } catch (err) {
      console.error("Failed to fetch AI sessions:", err);
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    fetchSessions(true);
  }, []);

  useEffect(() => {
    if (focusedSopId) {
      setActiveSessionId(null);
      setMessages([]);
      setInput("Tolong jelaskan isi lengkap dan poin-poin penting dari dokumen SOP ini.");
    }
  }, [focusedSopId]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isFullscreen]);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, sending]);

  const handleChatScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 120);
  };

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
    setInput("");
    localStorage.removeItem(lastSessionStorageKey);
    setSearchParams({}, { replace: true });
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      content: text,
      timestamp: new Date(),
    };

    const nextHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput("");
    setSending(true);

    try {
      const headers = getAuthHeaders();
      if (!headers) {
        toast.error("Sesi berakhir, silakan login ulang.");
        return;
      }

      const res = await axios.post(
        `${API_URL}/ai/chat`,
        {
          message: text,
          history: nextHistory,
          sopId: focusedSopId || undefined,
          sessionId: activeSessionId || undefined,
        },
        {
          headers,
          timeout: 60000,
        }
      );

      const returnedSessionId: string | undefined = res.data.sessionId;
      if (returnedSessionId) {
        setActiveSessionId(returnedSessionId);
        localStorage.setItem(lastSessionStorageKey, returnedSessionId);
        setSearchParams({ session: returnedSessionId }, { replace: true });
      }

      const aiMsg: ChatMessage = {
        id: res.data.assistantMessageId || `${Date.now()}-a`,
        role: "assistant",
        content: res.data.answer,
        sources: res.data.sources || [],
        model: res.data.model,
        provider: res.data.provider,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, aiMsg]);
      fetchStatus();
      fetchSessions(false);
    } catch (err: any) {
      const detail =
        err.response?.data?.detail ||
        err.message ||
        "Gagal menghubungi Asisten AI.";
      toast.error(detail);
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-err`,
          role: "assistant",
          content: `Maaf, permintaan belum berhasil diproses: ${detail}`,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleRenameSession = async (sessionId: string) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingSessionId(null);
      return;
    }
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      await axios.patch(
        `${API_URL}/ai/sessions/${sessionId}`,
        { title: trimmed },
        { headers }
      );
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, title: trimmed } : s))
      );
      setEditingSessionId(null);
      toast.success("Judul sesi diperbarui");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal mengubah judul sesi.");
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      await axios.delete(`${API_URL}/ai/sessions/${sessionId}`, { headers });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        handleNewChat();
      }
      toast.success("Riwayat sesi dihapus");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menghapus sesi.");
    }
  };

  const handleReindex = async () => {
    try {
      setReindexing(true);
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.post(
        `${API_URL}/ai/reindex`,
        {},
        { headers, timeout: 120000 }
      );
      toast.success(res.data.message || "Indeks AI berhasil diperbarui.");
      fetchStatus();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal melakukan re-index SOP.");
    } finally {
      setReindexing(false);
    }
  };

  const handleOpenPDF = async (sopId: string) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      toast.info("Membuka PDF...");
      const response = await fetch(`${API_URL}/sops/${sopId}/download`, { headers });
      if (!response.ok) {
        toast.error("File PDF tidak tersedia untuk dokumen ini.");
        return;
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    } catch (err: any) {
      toast.error(`Gagal membuka PDF: ${err.message}`);
    }
  };

  const handleCopyAllChats = async () => {
    if (messages.length === 0) return;
    const text = messages
      .map((m) => {
        const who = m.role === "user" ? "Anda" : "Asisten AI";
        const time = new Date(m.timestamp).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        });
        return `[${time}] ${who}:\n${m.content}`;
      })
      .join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Seluruh riwayat chat disalin ke clipboard");
    } catch {
      toast.error("Gagal menyalin riwayat chat");
    }
  };

  const filteredSessions = sessionFilter.trim()
    ? sessions.filter((s) =>
        s.title.toLowerCase().includes(sessionFilter.trim().toLowerCase())
      )
    : sessions;

  const filteredAllMessages = chatSearch.trim()
    ? messages.filter((m) =>
        m.content.toLowerCase().includes(chatSearch.trim().toLowerCase())
      )
    : messages;

  const activeSessionTitle =
    sessions.find((s) => s.id === activeSessionId)?.title ||
    "Pencarian Cerdas & Tanya Jawab SOP";

  const historySidebarCard = (
    <Card className="w-full md:w-64 shrink-0 flex flex-col bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-slate-200/80 dark:border-slate-800 shadow-lg overflow-hidden max-h-56 md:max-h-none">
      <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
        <Button
          type="button"
          onClick={handleNewChat}
          className="w-full h-8 text-xs justify-start gap-2 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" />
          Chat Baru
        </Button>

        {sessions.length > 3 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <Input
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              placeholder="Cari riwayat sesi..."
              className="h-7 pl-7 text-xs bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
            />
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
        {loadingSessions ? (
          <div className="flex items-center justify-center py-6 text-xs text-slate-400 gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Memuat riwayat...
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="text-center py-6 px-2 text-xs text-slate-400">
            {sessionFilter
              ? "Tidak ada sesi yang cocok."
              : "Belum ada riwayat sesi. Mulai chat untuk menyimpan otomatis."}
          </div>
        ) : (
          filteredSessions.map((sess) => {
            const isSelected = sess.id === activeSessionId;
            const isEditing = editingSessionId === sess.id;

            return (
              <div
                key={sess.id}
                className={`group rounded-lg px-2.5 py-2 transition-colors border ${
                  isSelected
                    ? "bg-blue-50/90 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-100"
                    : "bg-transparent border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300"
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1">
                    <Input
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRenameSession(sess.id);
                        if (e.key === "Escape") setEditingSessionId(null);
                      }}
                      autoFocus
                      className="h-6 text-xs px-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameSession(sess.id)}
                      className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingSessionId(null)}
                      className="p-1 text-slate-400 hover:bg-slate-200 rounded"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => loadSessionMessages(sess.id, true)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="text-xs font-medium truncate">{sess.title}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {formatSessionTime(sess.last_message_at || sess.updated_at)}
                      </p>
                    </button>

                    <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        title="Ubah judul"
                        onClick={() => {
                          setEditingSessionId(sess.id);
                          setEditingTitle(sess.title);
                        }}
                        className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 text-slate-400 hover:text-blue-600"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Hapus sesi"
                        onClick={() => handleDeleteSession(sess.id)}
                        className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </Card>
  );

  const chatCard = (
    <Card
      className={`flex flex-col border-slate-200/80 dark:border-slate-800 shadow-lg overflow-hidden ${
        isFullscreen
          ? "fixed inset-2 md:inset-4 z-[60] rounded-2xl shadow-2xl bg-white dark:bg-slate-900"
          : "flex-1 min-w-0 min-h-0 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md"
      }`}
    >
      <CardHeader className="border-b border-slate-100 dark:border-slate-800 py-2.5 px-4 shrink-0 flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2 min-w-0">
          {!isFullscreen && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowHistoryPanel((prev) => !prev)}
              title={showHistoryPanel ? "Sembunyikan panel riwayat" : "Tampilkan panel riwayat"}
              className="h-7 px-2 text-slate-600 hover:text-blue-600 shrink-0 gap-1 text-xs"
            >
              {showHistoryPanel ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Riwayat</span>
            </Button>
          )}
          <CardTitle className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 min-w-0">
            <Search className="h-4 w-4 text-blue-600 shrink-0" />
            <span className="truncate">{activeSessionTitle}</span>
            {messages.length > 0 && (
              <Badge variant="secondary" className="text-[11px] font-normal shrink-0">
                {messages.length} pesan
              </Badge>
            )}
          </CardTitle>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {messages.length > 0 && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleNewChat}
                className="h-7 text-xs px-2.5 gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Chat Baru
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAllChatsOpen(true)}
                className="h-7 text-xs px-2.5 gap-1.5 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50"
              >
                <MessagesSquare className="h-3.5 w-3.5" />
                Lihat Semua Chat
              </Button>
            </>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsFullscreen((prev) => !prev)}
            title={isFullscreen ? "Keluar dari layar penuh (Esc)" : "Perluas tampilan chat"}
            className="h-7 text-xs px-2.5 gap-1.5"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                Perkecil
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                Layar Penuh
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex-1 min-h-0 flex flex-col p-0 relative overflow-hidden">
        {/* Area Pesan Scrollable */}
        <div
          ref={scrollContainerRef}
          onScroll={handleChatScroll}
          className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-4 scroll-smooth"
        >
          {loadingMessages ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-purple-600" />
              Memuat percakapan...
            </div>
          ) : messages.length === 0 ? (
            <div className="py-4 md:py-6 text-center space-y-4">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-md">
                <Bot className="h-5 w-5" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-base">
                  Apa yang ingin Anda cari atau tanyakan?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Percakapan otomatis tersimpan per sesi di riwayat sebelah kiri agar tidak hilang saat web di-refresh.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-2xl mx-auto text-left">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 hover:bg-blue-50/70 hover:border-blue-300 text-xs text-slate-700 dark:text-slate-200 transition-all text-left shadow-sm"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {msg.role === "assistant" && (
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="h-3.5 w-3.5" />
                  </div>
                )}

                <div
                  className={`max-w-[88%] md:max-w-[82%] space-y-2 ${
                    msg.role === "user"
                      ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white px-3.5 py-2 rounded-2xl rounded-tr-sm shadow-sm text-sm"
                      : "bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 rounded-2xl rounded-tl-sm shadow-sm flex-1 min-w-0"
                  }`}
                >
                  {msg.role === "user" ? (
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  ) : (
                    <>
                      <FormattedAIText text={msg.content} />

                      {msg.model && (
                        <div className="pt-1 flex items-center gap-2 text-[11px] text-slate-400">
                          <span>
                            Dijawab oleh {msg.provider} ({msg.model})
                          </span>
                        </div>
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <FileText className="h-3.5 w-3.5 text-blue-600" />
                            Dokumen SOP Terkait ({msg.sources.length})
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {msg.sources.map((src) => (
                              <div
                                key={src.id}
                                className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-2 hover:border-blue-300 transition-colors"
                              >
                                <div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
                                      {src.code}
                                    </span>
                                    <Badge variant="outline" className="text-[10px] py-0">
                                      {src.department}
                                    </Badge>
                                  </div>
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mt-1 line-clamp-2">
                                    {src.title}
                                  </p>
                                  {src.snippet && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                                      {src.snippet}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 pt-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-[11px] px-2 gap-1 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 hover:bg-purple-50 dark:hover:bg-purple-950/50"
                                    onClick={() => {
                                      setSummaryTarget({
                                        id: src.id,
                                        code: src.code,
                                        title: src.title,
                                        department: src.department,
                                      });
                                      setSummaryOpen(true);
                                    }}
                                  >
                                    <Sparkles className="h-3 w-3" />
                                    Ringkas AI
                                  </Button>

                                  {src.has_pdf && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 text-[11px] px-2 gap-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                                      onClick={() => handleOpenPDF(src.id)}
                                    >
                                      <Eye className="h-3 w-3" />
                                      Buka PDF
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {msg.role === "user" && (
                  <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="h-3.5 w-3.5" />
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex gap-2.5 justify-start">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shrink-0">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-600" />
                Mencari dokumen SOP yang relevan & menyusun jawaban...
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Tombol melayang ke bawah jika user scroll ke atas */}
        {showScrollBottom && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={scrollToBottom}
            className="absolute bottom-20 right-5 h-8 px-2.5 rounded-full shadow-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs gap-1 z-10"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            Ke Bawah
          </Button>
        )}

        {/* Input Prompt (Selalu menempel rapi di bagian bawah card) */}
        <div className="border-t border-slate-100 dark:border-slate-800 px-3 py-2.5 bg-white/95 dark:bg-slate-900/95 shrink-0 flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Ketik pertanyaan atau deskripsi isi dokumen SOP yang Anda cari... (Enter untuk kirim)"
            rows={2}
            className="min-h-[44px] max-h-28 resize-none bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:ring-purple-500 text-sm"
          />
          <Button
            type="button"
            onClick={() => handleSend()}
            disabled={sending || !input.trim()}
            className="h-11 px-4 shrink-0 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white shadow-md"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="relative h-screen overflow-hidden bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex">
      <div className="fixed inset-0 pointer-events-none -z-10">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-200 dark:bg-blue-900 rounded-full mix-blend-multiply dark:mix-blend-normal blur-3xl opacity-40 dark:opacity-20 animate-blob" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-purple-200 dark:bg-purple-900 rounded-full mix-blend-multiply dark:mix-blend-normal blur-3xl opacity-40 dark:opacity-20 animate-blob animation-delay-2000" />
      </div>

      <Sidebar activeMenu="ai-assistant" />

      <div className={`ml-0 ${collapsed ? "lg:ml-20" : "lg:ml-64"} flex-1 min-w-0 flex flex-col h-screen overflow-hidden transition-all duration-300 ease-in-out`}>
        <Header />

        <main className="flex-1 min-h-0 p-3 md:p-4 flex flex-col max-w-7xl w-full mx-auto gap-2.5 overflow-hidden">
          {/* Header Halaman Ringkas */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 bg-clip-text text-transparent flex items-center gap-2">
                <Sparkles className="h-6 w-6 text-purple-600 dark:text-purple-400 shrink-0" />
                <span className="truncate">Asisten AI E-SOPRA</span>
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                Cari dokumen SOP berdasarkan isinya, buat ringkasan otomatis, dan riwayat tersimpan per sesi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {status && (
                <>
                  <Badge
                    variant={status.configured ? "default" : "destructive"}
                    className={`text-[11px] ${
                      status.configured
                        ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                        : ""
                    }`}
                  >
                    {status.configured
                      ? `Aktif • ${status.model}`
                      : "API Key Belum Diset"}
                  </Badge>
                  <Badge variant="outline" className="bg-white/80 dark:bg-slate-800/80 text-[11px]">
                    {status.indexedCount}/{status.totalSops} SOP
                  </Badge>
                </>
              )}

              {isAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReindex}
                  disabled={reindexing}
                  className="h-7 px-2.5 bg-white/80 dark:bg-slate-800/80 text-xs gap-1"
                >
                  <RefreshCw className={`h-3 w-3 ${reindexing ? "animate-spin" : ""}`} />
                  {reindexing ? "Mengindeks..." : "Re-index"}
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowHistoryPanel((prev) => !prev)}
                className="h-7 px-2.5 bg-white/80 dark:bg-slate-800/80 text-xs gap-1 md:hidden"
              >
                <History className="h-3 w-3" />
                Riwayat ({sessions.length})
              </Button>
            </div>
          </div>

          {status && !status.configured && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900 shrink-0">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">API Key AI belum dikonfigurasi:</span>{" "}
                tambahkan <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">AI_API_KEY</code> pada file{" "}
                <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">.env</code> lalu coba lagi.
              </div>
            </div>
          )}

          {focusedSopId && (
            <div className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between text-xs text-blue-800 shrink-0">
              <span className="truncate">Fokus diskusi pada SOP terpilih (ID: {focusedSopId})</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-blue-700 text-xs shrink-0"
                onClick={() => setSearchParams({})}
              >
                Cari Semua SOP
              </Button>
            </div>
          )}

          {isFullscreen && (
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[55]"
              onClick={() => setIsFullscreen(false)}
            />
          )}

          {/* Area Utama: Panel Riwayat Sesi + Area Chat */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-3 overflow-hidden">
            {showHistoryPanel && !isFullscreen && historySidebarCard}
            {chatCard}
          </div>
        </main>
      </div>

      {/* Modal Lihat Semua Chat */}
      <Dialog open={allChatsOpen} onOpenChange={setAllChatsOpen}>
        <DialogContent className="max-w-4xl h-[86vh] flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader className="shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                  <MessagesSquare className="h-5 w-5 text-blue-600" />
                  Seluruh Riwayat Percakapan ({messages.length} pesan)
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Baca ulang keseluruhan chat pada sesi ini atau cari kata kunci di dalamnya.
                </DialogDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyAllChats}
                disabled={messages.length === 0}
                className="gap-1.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
                Salin Semua Chat
              </Button>
            </div>

            <div className="relative pt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 mt-1 h-4 w-4 text-slate-400" />
              <Input
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Cari kata di dalam riwayat chat..."
                className="pl-9 h-9 text-sm"
              />
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3 my-2">
            {filteredAllMessages.length === 0 ? (
              <p className="text-center text-sm text-slate-500 py-10">
                Tidak ada pesan yang cocok dengan kata kunci "{chatSearch}".
              </p>
            ) : (
              filteredAllMessages.map((msg, idx) => (
                <div
                  key={msg.id}
                  className={`p-3.5 rounded-xl border ${
                    msg.role === "user"
                      ? "bg-blue-50/70 border-blue-200 dark:bg-blue-950/30 dark:border-blue-900"
                      : "bg-slate-50 border-slate-200 dark:bg-slate-800/70 dark:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={msg.role === "user" ? "default" : "secondary"}
                        className="text-[11px]"
                      >
                        #{idx + 1} • {msg.role === "user" ? "Anda" : "Asisten AI"}
                      </Badge>
                      {msg.model && (
                        <span className="text-[11px] text-slate-400">{msg.model}</span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(msg.timestamp).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  {msg.role === "user" ? (
                    <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                      {msg.content}
                    </p>
                  ) : (
                    <FormattedAIText text={msg.content} />
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-700 flex flex-wrap gap-1.5">
                      {msg.sources.map((src) => (
                        <Badge
                          key={src.id}
                          variant="outline"
                          className="text-[11px] bg-white dark:bg-slate-900"
                        >
                          {src.code} — {src.title}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AISummaryDialog
        open={summaryOpen}
        onOpenChange={setSummaryOpen}
        sop={summaryTarget}
      />
    </div>
  );
}
