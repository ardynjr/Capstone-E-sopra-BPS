import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import { notifyRealtimeUpdate, useRealtimeSubscription } from "@/lib/realtime";
import { getPageCache, setPageCache } from "@/lib/pageCache";
import { DEPARTMENTS } from "@/lib/departments";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import { useSidebarLayout } from "@/context/SidebarContext";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MessagesSquare,
  Hash,
  Users,
  Plus,
  Search,
  Send,
  Paperclip,
  FileText,
  Reply,
  Pencil,
  Trash2,
  Copy,
  Check,
  X,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  ArrowDown,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Image as ImageIcon,
  MessageCircle,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { MemberProfileDialog } from "@/components/forum/MemberProfileDialog";
import { SOPPickerDialog } from "@/components/forum/SOPPickerDialog";
import {
  ForumChannelItem,
  ForumMember,
  ForumMessageItem,
  ForumSOPRef,
  formatChannelPreviewTime,
  formatDateGroupLabel,
  formatFileSize,
  formatMessageTime,
  getForumAttachmentUrl,
  getRoleBadgeClass,
  getRoleLabel,
  getTeamStyle,
} from "@/components/forum/types";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

function renderTextWithLinks(text: string) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-blue-400/70 hover:text-blue-600 dark:hover:text-blue-300 break-all"
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function ChatForum() {
  const navigate = useNavigate();
  const { collapsed } = useSidebarLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUser = AuthService.getCurrentUser();
  const token = AuthService.getToken();
  const isModerator =
    currentUser?.role === "admin" || currentUser?.role === "kepala_bagian";

  const lastChannelStorageKey = `esopra_forum_last_channel_${currentUser?.id || "anon"}`;

  // Channels & active channel
  const cachedChannels = getPageCache<ForumChannelItem[]>("forum_channels");
  const cachedMembers = getPageCache<ForumMember[]>("forum_members");
  const initialChannelId = (() => {
    if (!cachedChannels || cachedChannels.length === 0) return null;
    const urlTarget = searchParams.get("channel");
    if (urlTarget) {
      const byUrl = cachedChannels.find((c) => c.id === urlTarget || c.slug === urlTarget);
      if (byUrl) return byUrl.id;
    }
    const saved = localStorage.getItem(lastChannelStorageKey);
    if (saved && cachedChannels.some((c) => c.id === saved)) return saved;
    return cachedChannels[0]?.id || null;
  })();

  const [channels, setChannels] = useState<ForumChannelItem[]>(() => cachedChannels || []);
  const [totalUnread, setTotalUnread] = useState(
    () => getPageCache<number>("forum_total_unread") || 0
  );
  const [activeChannelId, setActiveChannelId] = useState<string | null>(initialChannelId);
  const [loadingChannels, setLoadingChannels] = useState(() => !cachedChannels);
  const [channelSearch, setChannelSearch] = useState("");
  const [showTeamsSection, setShowTeamsSection] = useState(false);

  // Messages
  const initialMessages = initialChannelId
    ? getPageCache<ForumMessageItem[]>(`forum_msgs_${initialChannelId}`) || []
    : [];
  const [messages, setMessages] = useState<ForumMessageItem[]>(initialMessages);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageSearch, setMessageSearch] = useState("");
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  // Members
  const [members, setMembers] = useState<ForumMember[]>(() => cachedMembers || []);
  const [showMembersPanel, setShowMembersPanel] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberDeptFilter, setMemberDeptFilter] = useState("all");
  const [selectedProfile, setSelectedProfile] = useState<ForumMember | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  // Layout panels
  const [showChannelsPanel, setShowChannelsPanel] = useState(true);

  // Composer state
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ForumMessageItem | null>(null);
  const [editingMessage, setEditingMessage] = useState<ForumMessageItem | null>(null);
  const [attachedSop, setAttachedSop] = useState<ForumSOPRef | null>(null);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(null);
  const [sopPickerOpen, setSopPickerOpen] = useState(false);

  // Create topic modal
  const [createTopicOpen, setCreateTopicOpen] = useState(false);
  const [newTopicName, setNewTopicName] = useState("");
  const [newTopicDesc, setNewTopicDesc] = useState("");
  const [creatingTopic, setCreatingTopic] = useState(false);

  // Lightbox image preview
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    downloadUrl: string;
    name: string;
  } | null>(null);

  // Scroll refs
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const getAuthHeaders = useCallback(() => {
    const t = AuthService.getToken();
    return t ? { Authorization: `Bearer ${t}` } : null;
  }, []);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || null,
    [channels, activeChannelId]
  );

  // Clean up object URL for attached image preview
  useEffect(() => {
    if (!attachedFile || !attachedFile.type.startsWith("image/")) {
      setAttachedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachedFile);
    setAttachedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachedFile]);

  // Auto-resize composer textarea cleanly without clipping
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 40), 120)}px`;
  }, [input]);

  // Auto-expand team channels if searching or if active channel is a team channel
  useEffect(() => {
    if (channelSearch.trim()) {
      setShowTeamsSection(true);
    } else if (activeChannel?.type === "team") {
      setShowTeamsSection(true);
    }
  }, [channelSearch, activeChannel?.type]);

  const fetchMembers = useCallback(async () => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.get(`${API_URL}/forum/members`, { headers });
      const list = Array.isArray(res.data) ? res.data : [];
      setMembers(list);
      setPageCache("forum_members", list);
    } catch (err) {
      console.error("Failed to fetch forum members:", err);
    }
  }, [getAuthHeaders]);

  const fetchChannels = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoadingChannels(true);
        const headers = getAuthHeaders();
        if (!headers) return;
        const res = await axios.get(`${API_URL}/forum/channels`, { headers });
        const list: ForumChannelItem[] = Array.isArray(res.data?.channels)
          ? res.data.channels
          : [];
        const unread = Number(res.data?.total_unread || 0);
        setChannels(list);
        setTotalUnread(unread);
        setPageCache("forum_channels", list);
        setPageCache("forum_total_unread", unread);

        setActiveChannelId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          const urlTarget = searchParams.get("channel");
          if (urlTarget) {
            const byUrl = list.find(
              (c) => c.id === urlTarget || c.slug === urlTarget
            );
            if (byUrl) return byUrl.id;
          }
          const saved = localStorage.getItem(lastChannelStorageKey);
          if (saved && list.some((c) => c.id === saved)) return saved;
          return list[0]?.id || null;
        });
      } catch (err) {
        if (!silent) {
          console.error("Failed to fetch forum channels:", err);
          toast.error("Gagal memuat ruang diskusi forum.");
        }
      } finally {
        if (!silent) setLoadingChannels(false);
      }
    },
    [getAuthHeaders, lastChannelStorageKey, searchParams]
  );

  const fetchMessages = useCallback(
    async (channelId: string, options?: { silent?: boolean; markRead?: boolean }) => {
      const { silent = false, markRead = false } = options || {};
      try {
        if (!silent) setLoadingMessages(true);
        const headers = getAuthHeaders();
        if (!headers) return;

        const res = await axios.get(`${API_URL}/forum/channels/${channelId}/messages`, {
          params: {
            limit: 120,
            markRead: markRead ? "true" : "false",
          },
          headers,
        });

        const nextMsgs: ForumMessageItem[] = Array.isArray(res.data?.messages)
          ? res.data.messages
          : [];
        setMessages(nextMsgs);
        setPageCache(`forum_msgs_${channelId}`, nextMsgs);

        if (markRead) {
          setChannels((prev) =>
            prev.map((c) => (c.id === channelId ? { ...c, unread_count: 0 } : c))
          );
          notifyRealtimeUpdate("forum_read");
        }
      } catch (err) {
        if (!silent) {
          console.error("Failed to fetch channel messages:", err);
          toast.error("Gagal memuat pesan.");
        }
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [getAuthHeaders]
  );

  useEffect(() => {
    fetchChannels(Boolean(cachedChannels));
    fetchMembers();
  }, [fetchChannels, fetchMembers]);

  // Load messages when activeChannelId changes
  useEffect(() => {
    if (!activeChannelId) return;
    localStorage.setItem(lastChannelStorageKey, activeChannelId);
    const ch = channels.find((c) => c.id === activeChannelId);
    if (ch) {
      setSearchParams({ channel: ch.slug }, { replace: true });
    }
    isNearBottomRef.current = true;
    setEditingMessage(null);
    setReplyTo(null);
    const cachedMsgs = getPageCache<ForumMessageItem[]>(`forum_msgs_${activeChannelId}`);
    if (cachedMsgs) {
      setMessages(cachedMsgs);
    }
    fetchMessages(activeChannelId, { silent: Boolean(cachedMsgs), markRead: true }).then(() => {
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "auto" });
      }, 40);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChannelId]);

  // Periodic background polling for live group chat sync
  useRealtimeSubscription(
    useCallback(async () => {
      await fetchChannels(true);
      if (activeChannelId) {
        const shouldMarkRead = isNearBottomRef.current && !document.hidden;
        await fetchMessages(activeChannelId, {
          silent: true,
          markRead: shouldMarkRead,
        });
        if (isNearBottomRef.current) {
          setTimeout(() => {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }, 40);
        }
      }
    }, [activeChannelId, fetchChannels, fetchMessages]),
    3000
  );

  const handleMessagesScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
  };

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    if (activeChannelId && activeChannel && activeChannel.unread_count > 0) {
      markChannelRead(activeChannelId);
    }
  };

  const markChannelRead = async (channelId: string) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      await axios.post(`${API_URL}/forum/channels/${channelId}/read`, {}, { headers });
      await fetchChannels(true);
      notifyRealtimeUpdate("forum_read");
    } catch (err) {
      console.error("Failed to mark read:", err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      await axios.post(`${API_URL}/forum/channels/read-all`, {}, { headers });
      await fetchChannels(true);
      notifyRealtimeUpdate("forum_read");
      toast.success("Semua ruang diskusi ditandai telah dibaca");
    } catch {
      toast.error("Gagal menandai semua pesan dibaca");
    }
  };

  const handleSelectFile = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      toast.error("Ukuran file maksimal 5MB.");
      return;
    }
    setAttachedFile(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = item.type.split("/")[1] || "png";
          const file = new File([blob], `gambar-${Date.now()}.${ext}`, {
            type: item.type,
          });
          handleSelectFile(file);
          toast.info("Gambar dari clipboard siap dikirim");
          break;
        }
      }
    }
  };

  const handleSendOrUpdate = async () => {
    if (!activeChannelId || sending) return;

    const trimmed = input.trim();

    if (editingMessage) {
      if (!trimmed && !editingMessage.attachment_id && !editingMessage.sop_id) {
        toast.error("Isi pesan tidak boleh kosong.");
        return;
      }
      try {
        setSending(true);
        const headers = getAuthHeaders();
        if (!headers) return;
        const res = await axios.patch(
          `${API_URL}/forum/messages/${editingMessage.id}`,
          { content: trimmed },
          { headers }
        );
        setMessages((prev) =>
          prev.map((m) => (m.id === editingMessage.id ? res.data : m))
        );
        setEditingMessage(null);
        setInput("");
        toast.success("Pesan diperbarui");
        notifyRealtimeUpdate("forum_updated");
      } catch (err: any) {
        toast.error(err.response?.data?.detail || "Gagal mengedit pesan.");
      } finally {
        setSending(false);
      }
      return;
    }

    if (!trimmed && !attachedFile && !attachedSop) {
      toast.error("Tulis pesan, tautkan SOP, atau lampirkan file terlebih dahulu.");
      return;
    }

    try {
      setSending(true);
      const headers = getAuthHeaders();
      if (!headers) return;

      let res;
      if (attachedFile) {
        const formData = new FormData();
        formData.append("content", trimmed);
        if (replyTo) formData.append("reply_to_id", replyTo.id);
        if (attachedSop) formData.append("sop_id", attachedSop.id);
        formData.append("file", attachedFile);

        res = await axios.post(
          `${API_URL}/forum/channels/${activeChannelId}/messages`,
          formData,
          { headers }
        );
      } else {
        res = await axios.post(
          `${API_URL}/forum/channels/${activeChannelId}/messages`,
          {
            content: trimmed,
            reply_to_id: replyTo?.id || null,
            sop_id: attachedSop?.id || null,
          },
          { headers }
        );
      }

      setMessages((prev) => [...prev, res.data]);
      setInput("");
      setReplyTo(null);
      setAttachedSop(null);
      setAttachedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";

      isNearBottomRef.current = true;
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 50);

      await fetchChannels(true);
      notifyRealtimeUpdate("forum_updated");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal mengirim pesan.");
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msg: ForumMessageItem) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.delete(`${API_URL}/forum/messages/${msg.id}`, {
        headers,
      });
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.data : m)));
      if (editingMessage?.id === msg.id) {
        setEditingMessage(null);
        setInput("");
      }
      if (replyTo?.id === msg.id) setReplyTo(null);
      toast.success("Pesan dihapus");
      await fetchChannels(true);
      notifyRealtimeUpdate("forum_updated");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menghapus pesan.");
    }
  };

  const handleStartEdit = (msg: ForumMessageItem) => {
    setReplyTo(null);
    setAttachedFile(null);
    setAttachedSop(null);
    setEditingMessage(msg);
    setInput(msg.content || "");
    setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleStartReply = (msg: ForumMessageItem) => {
    setEditingMessage(null);
    setReplyTo(msg);
    setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTopicName.trim();
    if (clean.length < 2) {
      toast.error("Nama topik minimal 2 karakter.");
      return;
    }
    try {
      setCreatingTopic(true);
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.post(
        `${API_URL}/forum/channels`,
        { name: clean, description: newTopicDesc.trim() },
        { headers }
      );
      const created: ForumChannelItem = res.data;
      setChannels((prev) => [created, ...prev]);
      setActiveChannelId(created.id);
      setNewTopicName("");
      setNewTopicDesc("");
      setCreateTopicOpen(false);
      toast.success(`Topik "${created.name}" dibuat`);
      notifyRealtimeUpdate("forum_updated");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal membuat topik diskusi.");
    } finally {
      setCreatingTopic(false);
    }
  };

  const handleDeleteTopic = async (channel: ForumChannelItem) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      await axios.delete(`${API_URL}/forum/channels/${channel.id}`, { headers });
      const remaining = channels.filter((c) => c.id !== channel.id);
      setChannels(remaining);
      if (activeChannelId === channel.id) {
        setActiveChannelId(remaining[0]?.id || null);
      }
      toast.success(`Topik "${channel.name}" dihapus`);
      notifyRealtimeUpdate("forum_updated");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menghapus topik.");
    }
  };

  const handleOpenProfile = (member?: ForumMember | null) => {
    if (!member) return;
    setSelectedProfile(member);
    setProfileOpen(true);
  };

  const handleOpenSopPdf = async (sopId: string) => {
    try {
      const headers = getAuthHeaders();
      if (!headers) return;
      toast.info("Membuka PDF SOP...");
      const response = await fetch(`${API_URL}/sops/${sopId}/download`, { headers });
      if (!response.ok) {
        toast.error("File PDF belum tersedia untuk SOP ini.");
        return;
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
    } catch (err: any) {
      toast.error(`Gagal membuka PDF: ${err.message}`);
    }
  };

  const jumpToMessage = (messageId: string) => {
    const el = document.getElementById(`forum-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMsgId(messageId);
      setTimeout(() => setHighlightedMsgId(null), 1800);
    } else {
      toast.info("Pesan asli berada di riwayat yang lebih lama.");
    }
  };

  // Filtered channels
  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description || "").toLowerCase().includes(q) ||
        (c.department || "").toLowerCase().includes(q)
    );
  }, [channels, channelSearch]);

  const generalChannels = filteredChannels.filter((c) => c.type === "general");
  const topicChannels = filteredChannels.filter((c) => c.type === "topic");
  const teamChannels = filteredChannels.filter((c) => c.type === "team");

  // Filtered messages
  const displayedMessages = useMemo(() => {
    const q = messageSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        (m.content || "").toLowerCase().includes(q) ||
        (m.sender?.full_name || "").toLowerCase().includes(q) ||
        (m.sop?.title || "").toLowerCase().includes(q) ||
        (m.sop?.code || "").toLowerCase().includes(q) ||
        (m.attachment_name || "").toLowerCase().includes(q)
    );
  }, [messages, messageSearch]);

  // Filtered members
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (memberDeptFilter !== "all" && (m.department || "") !== memberDeptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.department || "").toLowerCase().includes(q) ||
        getRoleLabel(m.role).toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch, memberDeptFilter]);

  const renderChannelRow = (ch: ForumChannelItem) => {
    const isActive = ch.id === activeChannelId;
    const teamStyle = ch.department ? getTeamStyle(ch.department) : null;
    const canDeleteTopic =
      ch.type === "topic" && (ch.created_by === currentUser?.id || isModerator);

    return (
      <div
        key={ch.id}
        className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition-all border ${
          isActive
            ? "bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-950/50 dark:to-purple-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-100 shadow-xs"
            : "border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300"
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveChannelId(ch.id)}
          className="flex-1 min-w-0 flex items-center gap-2 text-left"
        >
          <span
            className="h-2 w-2 rounded-full shrink-0"
            style={{
              backgroundColor:
                ch.type === "general"
                  ? "#3b82f6"
                  : teamStyle?.color || "#8b5cf6",
            }}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span
                className={`text-xs truncate ${
                  ch.unread_count > 0 || isActive ? "font-semibold" : "font-medium"
                }`}
              >
                {ch.name}
              </span>
              {ch.last_message?.created_at && (
                <span className="text-[10px] text-slate-400 shrink-0">
                  {formatChannelPreviewTime(ch.last_message.created_at)}
                </span>
              )}
            </div>
            {ch.last_message && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                <span className="font-medium">{ch.last_message.sender_name}:</span>{" "}
                {ch.last_message.content ||
                  (ch.last_message.attachment_name
                    ? `📎 ${ch.last_message.attachment_name}`
                    : "📄 Menautkan SOP")}
              </p>
            )}
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {ch.unread_count > 0 && (
            <Badge className="h-4 min-w-4 px-1 justify-center bg-blue-600 hover:bg-blue-600 text-white text-[10px] font-bold rounded-full">
              {ch.unread_count > 99 ? "99+" : ch.unread_count}
            </Badge>
          )}
          {canDeleteTopic && (
            <button
              type="button"
              title="Hapus topik"
              onClick={() => handleDeleteTopic(ch)}
              className="p-0.5 rounded opacity-100 md:opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600 hover:bg-white dark:hover:bg-slate-700 transition-opacity"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="relative h-screen overflow-hidden bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex">
      <div className="fixed inset-0 pointer-events-none -z-10">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-200 dark:bg-blue-900 rounded-full mix-blend-multiply dark:mix-blend-normal blur-3xl opacity-40 dark:opacity-20 animate-blob" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-purple-200 dark:bg-purple-900 rounded-full mix-blend-multiply dark:mix-blend-normal blur-3xl opacity-40 dark:opacity-20 animate-blob animation-delay-2000" />
      </div>

      <Sidebar activeMenu="chat-forum" />

      <div className={`ml-0 ${collapsed ? "lg:ml-20" : "lg:ml-64"} flex-1 min-w-0 flex flex-col h-screen overflow-hidden transition-all duration-300 ease-in-out`}>
        <Header />

        <main className="flex-1 min-h-0 p-2.5 md:p-4 flex flex-col max-w-7xl w-full mx-auto gap-2 overflow-hidden">
          {/* Header Halaman Ringkas */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex items-center gap-2">
              <MessagesSquare className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h1 className="text-lg md:text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 bg-clip-text text-transparent truncate">
                Chat Forum
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {totalUnread > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleMarkAllRead}
                  className="h-7 px-2.5 bg-white/80 dark:bg-slate-800/80 text-xs gap-1"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Tandai Dibaca</span> ({totalUnread})
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                onClick={() => setCreateTopicOpen(true)}
                className="h-7 px-2.5 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white border-0 text-xs gap-1 shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Topik Baru
              </Button>
            </div>
          </div>

          {/* 2-Pane Utama: Ruang Diskusi + Area Chat (Anggota di Drawer) */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-2.5 overflow-hidden">
            {/* Panel Kiri: Ruang & Topik Diskusi */}
            {showChannelsPanel && (
              <Card className="w-full md:w-56 lg:w-60 shrink-0 flex flex-col bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-slate-200/80 dark:border-slate-800 shadow-lg overflow-hidden max-h-48 md:max-h-none">
                <div className="p-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <Input
                      value={channelSearch}
                      onChange={(e) => setChannelSearch(e.target.value)}
                      placeholder="Cari ruang..."
                      className="h-7 pl-7 text-xs bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-2.5">
                  {loadingChannels ? (
                    <div className="flex items-center justify-center py-6 text-xs text-slate-400 gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Memuat...
                    </div>
                  ) : filteredChannels.length === 0 ? (
                    <div className="text-center py-5 text-xs text-slate-400">
                      Ruang tidak ditemukan.
                    </div>
                  ) : (
                    <>
                      {generalChannels.length > 0 && (
                        <div className="space-y-0.5">
                          <p className="px-2 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Utama
                          </p>
                          {generalChannels.map(renderChannelRow)}
                        </div>
                      )}

                      <div className="space-y-0.5">
                        <div className="px-2 pb-0.5 flex items-center justify-between">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Topik ({topicChannels.length})
                          </p>
                          <button
                            type="button"
                            onClick={() => setCreateTopicOpen(true)}
                            className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                          >
                            <Plus className="h-3 w-3" />
                            Buat
                          </button>
                        </div>
                        {topicChannels.length > 0 && topicChannels.map(renderChannelRow)}
                      </div>

                      {teamChannels.length > 0 && (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => setShowTeamsSection((p) => !p)}
                            className="w-full px-2 py-1 rounded-md flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/60 dark:hover:bg-slate-800/50"
                          >
                            <span>Channel Tim ({teamChannels.length})</span>
                            {showTeamsSection ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {showTeamsSection && teamChannels.map(renderChannelRow)}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </Card>
            )}

            {/* Panel Tengah: Area Chat Forum */}
            <Card className="flex-1 min-w-0 min-h-0 flex flex-col bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-slate-200/80 dark:border-slate-800 shadow-lg overflow-hidden">
              {/* Header Channel Aktif */}
              <CardHeader className="border-b border-slate-100 dark:border-slate-800 py-2.5 px-3 sm:px-4 shrink-0 flex flex-row items-center justify-between gap-2 space-y-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowChannelsPanel((p) => !p)}
                    className="h-7 px-2 text-slate-600 dark:text-slate-300 hover:text-blue-600 shrink-0 gap-1 text-xs"
                    title={showChannelsPanel ? "Sembunyikan daftar ruang" : "Tampilkan daftar ruang"}
                  >
                    {showChannelsPanel ? (
                      <PanelLeftClose className="h-4 w-4" />
                    ) : (
                      <PanelLeftOpen className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">Ruang</span>
                  </Button>

                  <div className="min-w-0">
                    <CardTitle className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 min-w-0">
                      <Hash className="h-4 w-4 text-blue-600 shrink-0" />
                      <span className="truncate">
                        {activeChannel?.name || "Pilih Ruang Diskusi"}
                      </span>
                      {activeChannel?.type === "team" && activeChannel.department && (
                        <Badge variant="secondary" className="text-[10px] shrink-0">
                          {activeChannel.department}
                        </Badge>
                      )}
                    </CardTitle>
                    {activeChannel?.description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {activeChannel.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {activeChannel && activeChannel.unread_count > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => markChannelRead(activeChannel.id)}
                      className="h-7 px-2 text-xs text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 gap-1"
                      title="Tandai ruang ini telah dibaca"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span className="hidden lg:inline">Dibaca</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant={showMessageSearch ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => {
                      setShowMessageSearch((p) => !p);
                      if (showMessageSearch) setMessageSearch("");
                    }}
                    className="h-7 px-2 text-xs gap-1"
                    title="Cari pesan dalam ruang ini"
                  >
                    <Search className="h-3.5 w-3.5" />
                  </Button>

                  <Button
                    type="button"
                    variant={showMembersPanel ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setShowMembersPanel((p) => !p)}
                    className="h-7 px-2 text-xs gap-1"
                    title="Lihat daftar & profil anggota"
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Anggota ({members.length})</span>
                  </Button>
                </div>
              </CardHeader>

              {/* Inline Search Pesan */}
              {showMessageSearch && (
                <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center gap-2 shrink-0">
                  <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <Input
                    value={messageSearch}
                    onChange={(e) => setMessageSearch(e.target.value)}
                    placeholder="Cari isi pesan, pengirim, kode SOP, atau nama file..."
                    className="h-7 text-xs bg-white dark:bg-slate-900"
                    autoFocus
                  />
                  {messageSearch && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setMessageSearch("")}
                      className="h-7 px-2 text-xs"
                    >
                      Reset
                    </Button>
                  )}
                </div>
              )}

              {/* Daftar Pesan */}
              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={scrollContainerRef}
                  onScroll={handleMessagesScroll}
                  className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 space-y-3"
                >
                  {loadingMessages ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2">
                      <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                      <p className="text-xs">Memuat percakapan...</p>
                    </div>
                  ) : displayedMessages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center px-4 py-10">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center mb-3">
                        <MessageCircle className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                      </div>
                      <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {messageSearch
                          ? "Tidak ada pesan yang cocok"
                          : `Mulai diskusi di ${activeChannel?.name || "Forum"}`}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1">
                        {messageSearch
                          ? "Coba kata kunci lain atau hapus filter pencarian."
                          : "Kirim pesan pertama, bagikan dokumen SOP, atau lampirkan gambar/file untuk dibahas bersama."}
                      </p>
                    </div>
                  ) : (
                    displayedMessages.map((msg, idx) => {
                      const prevMsg = idx > 0 ? displayedMessages[idx - 1] : null;
                      const currentGroup = formatDateGroupLabel(msg.created_at);
                      const prevGroup = prevMsg
                        ? formatDateGroupLabel(prevMsg.created_at)
                        : null;
                      const showDateSeparator = currentGroup !== prevGroup;

                      const isOwn = msg.user_id === currentUser?.id;
                      const sender = msg.sender || {
                        id: msg.user_id,
                        full_name: "Anggota",
                        email: "",
                        role: "staf",
                      };
                      const teamStyle = getTeamStyle(sender.department);
                      const canEdit = isOwn && !msg.is_deleted;
                      const canDelete = (isOwn || isModerator) && !msg.is_deleted;
                      const isImageAttachment =
                        Boolean(msg.attachment_id) &&
                        Boolean(msg.attachment_mime?.startsWith("image/"));

                      const attachmentInlineUrl = msg.attachment_id
                        ? getForumAttachmentUrl(msg.attachment_id, token, false)
                        : null;
                      const attachmentDownloadUrl = msg.attachment_id
                        ? getForumAttachmentUrl(msg.attachment_id, token, true)
                        : null;

                      return (
                        <div key={msg.id}>
                          {showDateSeparator && (
                            <div className="flex items-center justify-center my-3">
                              <span className="px-3 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700">
                                {currentGroup}
                              </span>
                            </div>
                          )}

                          <div
                            id={`forum-msg-${msg.id}`}
                            className={`group flex gap-2.5 sm:gap-3 rounded-xl p-2 -mx-2 transition-colors ${
                              highlightedMsgId === msg.id
                                ? "bg-amber-100/80 dark:bg-amber-900/30"
                                : isOwn
                                ? "bg-blue-50/40 dark:bg-blue-950/15 hover:bg-blue-50/70 dark:hover:bg-blue-950/25"
                                : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                            }`}
                          >
                            {/* Avatar Profil Anggota */}
                            <button
                              type="button"
                              onClick={() => handleOpenProfile(sender)}
                              className="shrink-0 mt-0.5 focus:outline-none"
                              title={`Lihat profil ${sender.full_name}`}
                            >
                              <Avatar className="h-9 w-9 border border-slate-200 dark:border-slate-700 shadow-xs hover:ring-2 hover:ring-blue-400 transition-all">
                                <AvatarImage
                                  src={sender.avatar_url?.trim() || undefined}
                                  alt={sender.full_name}
                                />
                                <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white text-xs font-bold">
                                  {sender.full_name?.charAt(0).toUpperCase() || "?"}
                                </AvatarFallback>
                              </Avatar>
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              {/* Baris Nama, Role, Tim & Waktu */}
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenProfile(sender)}
                                    className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate"
                                  >
                                    {sender.full_name}
                                  </button>

                                  {isOwn && (
                                    <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                                      (Anda)
                                    </span>
                                  )}

                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] px-1.5 py-0 leading-4 ${getRoleBadgeClass(
                                      sender.role
                                    )}`}
                                  >
                                    {getRoleLabel(sender.role)}
                                  </Badge>

                                  {sender.department && (
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] px-1.5 py-0 leading-4 ${
                                        teamStyle
                                          ? `${teamStyle.bgColor} ${teamStyle.textColor} ${teamStyle.borderColor}`
                                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                      }`}
                                    >
                                      {sender.department}
                                    </Badge>
                                  )}

                                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                    {formatMessageTime(msg.created_at)}
                                  </span>

                                  {msg.is_edited && !msg.is_deleted && (
                                    <span className="text-[10px] text-slate-400 italic">
                                      (diedit)
                                    </span>
                                  )}
                                </div>

                                {/* Aksi Hover Pesan */}
                                {!msg.is_deleted && (
                                  <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                    <button
                                      type="button"
                                      title="Balas pesan"
                                      onClick={() => handleStartReply(msg)}
                                      className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800"
                                    >
                                      <Reply className="h-3.5 w-3.5" />
                                    </button>
                                    {msg.content && (
                                      <button
                                        type="button"
                                        title="Salin teks"
                                        onClick={() => {
                                          navigator.clipboard.writeText(msg.content);
                                          toast.success("Pesan disalin");
                                        }}
                                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {canEdit && (
                                      <button
                                        type="button"
                                        title="Edit pesan"
                                        onClick={() => handleStartEdit(msg)}
                                        className="p-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-white dark:hover:bg-slate-800"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        title="Hapus pesan"
                                        onClick={() => handleDeleteMessage(msg)}
                                        className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-white dark:hover:bg-slate-800"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Isi Pesan */}
                              {msg.is_deleted ? (
                                <p className="text-xs italic text-slate-400 dark:text-slate-500">
                                  Pesan ini telah dihapus.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {/* Kutipan Balasan (Reply Quote) */}
                                  {msg.replyTo && (
                                    <button
                                      type="button"
                                      onClick={() => jumpToMessage(msg.replyTo!.id)}
                                      className="w-full max-w-xl text-left flex items-start gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100/90 dark:bg-slate-800/80 border-l-4 border-blue-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                                    >
                                      <Reply className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
                                      <div className="min-w-0 flex-1">
                                        <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 truncate">
                                          {msg.replyTo.sender?.full_name || "Anggota"}
                                        </p>
                                        <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                          {msg.replyTo.is_deleted
                                            ? "Pesan telah dihapus"
                                            : msg.replyTo.content ||
                                              (msg.replyTo.attachment_name
                                                ? `📎 ${msg.replyTo.attachment_name}`
                                                : "📄 Tautan SOP")}
                                        </p>
                                      </div>
                                    </button>
                                  )}

                                  {/* Teks Utama */}
                                  {msg.content && (
                                    <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                                      {renderTextWithLinks(msg.content)}
                                    </div>
                                  )}

                                  {/* Kartu SOP Tertaut */}
                                  {msg.sop && (
                                    <div className="max-w-lg rounded-xl border border-blue-200 dark:border-blue-800/80 bg-gradient-to-r from-blue-50/80 to-indigo-50/70 dark:from-blue-950/40 dark:to-indigo-950/30 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                          <Badge variant="outline" className="text-[10px] font-mono bg-white/80 dark:bg-slate-900">
                                            {msg.sop.code}
                                          </Badge>
                                          <Badge variant="secondary" className="text-[10px]">
                                            {msg.sop.department}
                                          </Badge>
                                        </div>
                                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                          {msg.sop.title}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleOpenSopPdf(msg.sop!.id)}
                                          className="h-7 px-2 text-[11px] bg-white dark:bg-slate-900 gap-1"
                                        >
                                          <Eye className="h-3 w-3" />
                                          PDF
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          onClick={() =>
                                            navigate(
                                              `/management?search=${encodeURIComponent(
                                                msg.sop!.code
                                              )}`
                                            )
                                          }
                                          className="h-7 px-2 text-[11px] bg-white dark:bg-slate-900 gap-1"
                                        >
                                          <ExternalLink className="h-3 w-3" />
                                          Detail
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          onClick={() =>
                                            navigate(`/ai?sopId=${msg.sop!.id}`)
                                          }
                                          className="h-7 px-2 text-[11px] bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 gap-1"
                                          title="Diskusikan SOP ini dengan Asisten AI"
                                        >
                                          <Sparkles className="h-3 w-3" />
                                          AI
                                        </Button>
                                      </div>
                                    </div>
                                  )}

                                  {/* Lampiran Gambar / File */}
                                  {msg.attachment_id && attachmentInlineUrl && (
                                    <div>
                                      {isImageAttachment ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLightboxImage({
                                              url: attachmentInlineUrl,
                                              downloadUrl: attachmentDownloadUrl!,
                                              name: msg.attachment_name || "gambar",
                                            })
                                          }
                                          className="block group/img relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 max-w-xs sm:max-w-sm shadow-xs"
                                        >
                                          <img
                                            src={attachmentInlineUrl}
                                            alt={msg.attachment_name || "Lampiran"}
                                            className="max-h-64 w-auto object-cover group-hover/img:brightness-95 transition"
                                            loading="lazy"
                                          />
                                        </button>
                                      ) : (
                                        <a
                                          href={attachmentDownloadUrl || attachmentInlineUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors max-w-sm"
                                        >
                                          <div className="h-8 w-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center shrink-0">
                                            <Paperclip className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                          </div>
                                          <div className="min-w-0 flex-1 text-left">
                                            <p className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                                              {msg.attachment_name || "Lampiran"}
                                            </p>
                                            <p className="text-[10px] text-slate-400">
                                              {formatFileSize(msg.attachment_size)}
                                            </p>
                                          </div>
                                          <Download className="h-4 w-4 text-slate-400 shrink-0" />
                                        </a>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                {/* Tombol Scroll ke Bawah */}
                {showScrollBottom && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={scrollToBottom}
                    className="absolute bottom-3 right-4 h-8 px-3 rounded-full shadow-lg bg-blue-600 hover:bg-blue-700 text-white text-xs gap-1"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    Ke Bawah
                  </Button>
                )}
              </div>

              {/* Composer / Input Pesan */}
              <div className="border-t border-slate-100 dark:border-slate-800 p-2.5 sm:p-3 bg-slate-50/60 dark:bg-slate-900/80 space-y-2 shrink-0">
                {/* Banner Reply / Edit / SOP / File */}
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Reply className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-semibold text-blue-800 dark:text-blue-200">
                          Membalas {replyTo.sender?.full_name || "Anggota"}:
                        </span>{" "}
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {replyTo.content ||
                            (replyTo.attachment_name
                              ? `📎 ${replyTo.attachment_name}`
                              : "📄 Tautan SOP")}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {editingMessage && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Pencil className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span className="font-semibold text-amber-800 dark:text-amber-200">
                        Mengedit pesan
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMessage(null);
                        setInput("");
                      }}
                      className="p-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {(attachedSop || attachedFile) && !editingMessage && (
                  <div className="flex flex-wrap items-center gap-2">
                    {attachedSop && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs max-w-xs">
                        <FileText className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                        <span className="truncate font-medium text-blue-900 dark:text-blue-200">
                          {attachedSop.code} • {attachedSop.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAttachedSop(null)}
                          className="text-slate-400 hover:text-red-500 ml-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {attachedFile && (
                      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 text-xs max-w-xs">
                        {attachedPreviewUrl ? (
                          <img
                            src={attachedPreviewUrl}
                            alt="Preview"
                            className="h-6 w-6 rounded object-cover shrink-0"
                          />
                        ) : (
                          <ImageIcon className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                        )}
                        <span className="truncate font-medium text-purple-900 dark:text-purple-200">
                          {attachedFile.name} ({formatFileSize(attachedFile.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachedFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = "";
                          }}
                          className="text-slate-400 hover:text-red-500"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  {!editingMessage && (
                    <div className="flex items-center gap-1 shrink-0 pb-0.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip"
                        onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 w-9 p-0 bg-white dark:bg-slate-800"
                        title="Lampirkan gambar atau file (maks 5MB)"
                        disabled={!activeChannelId || sending}
                      >
                        <Paperclip className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSopPickerOpen(true)}
                        className="h-9 w-9 p-0 bg-white dark:bg-slate-800"
                        title="Tautkan dokumen SOP"
                        disabled={!activeChannelId || sending}
                      >
                        <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      </Button>
                    </div>
                  )}

                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onPaste={handlePaste}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendOrUpdate();
                      }
                      if (e.key === "Escape" && editingMessage) {
                        setEditingMessage(null);
                        setInput("");
                      }
                    }}
                    placeholder={
                      activeChannel
                        ? `Tulis pesan di ${activeChannel.name}...`
                        : "Pilih ruang diskusi..."
                    }
                    rows={1}
                    disabled={!activeChannelId || sending}
                    className="flex-1 min-h-[40px] max-h-[120px] w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm leading-5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/60 resize-none overflow-y-auto disabled:opacity-50"
                  />

                  <Button
                    type="button"
                    onClick={handleSendOrUpdate}
                    disabled={
                      !activeChannelId ||
                      sending ||
                      (!input.trim() && !attachedFile && !attachedSop && !editingMessage)
                    }
                    className="h-10 px-3 sm:px-4 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white shrink-0 gap-1.5"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : editingMessage ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">
                      {editingMessage ? "Simpan" : "Kirim"}
                    </span>
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </main>
      </div>

      {/* Drawer Daftar Anggota & Profil */}
      <Sheet open={showMembersPanel} onOpenChange={setShowMembersPanel}>
        <SheetContent
          side="right"
          className="w-80 sm:w-96 p-0 flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
        >
          <SheetHeader className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5 text-left">
            <div>
              <SheetTitle className="text-sm font-bold flex items-center gap-2">
                <Users className="h-4 w-4 text-blue-600" />
                Anggota Forum ({filteredMembers.length})
              </SheetTitle>
              <SheetDescription className="text-xs">
                Klik anggota untuk melihat detail profilnya.
              </SheetDescription>
            </div>

            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Cari nama, tim, atau jabatan..."
                className="h-8 pl-8 text-xs bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <Select value={memberDeptFilter} onValueChange={setMemberDeptFilter}>
              <SelectTrigger className="h-8 text-xs bg-slate-50 dark:bg-slate-800">
                <SelectValue placeholder="Semua Tim" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Tim</SelectItem>
                {DEPARTMENTS.map((dept) => (
                  <SelectItem key={dept} value={dept}>
                    {dept}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SheetHeader>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1">
            {filteredMembers.length === 0 ? (
              <p className="text-center py-8 text-xs text-slate-400">
                Tidak ada anggota yang cocok.
              </p>
            ) : (
              filteredMembers.map((member) => {
                const teamStyle = getTeamStyle(member.department);
                const isSelf = member.id === currentUser?.id;

                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => handleOpenProfile(member)}
                    className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors text-left"
                  >
                    <Avatar className="h-9 w-9 border border-slate-200 dark:border-slate-700 shrink-0">
                      <AvatarImage
                        src={member.avatar_url?.trim() || undefined}
                        alt={member.full_name}
                      />
                      <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white text-xs font-bold">
                        {member.full_name?.charAt(0).toUpperCase() || "?"}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {member.full_name}
                        </p>
                        {isSelf && (
                          <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold shrink-0">
                            (Anda)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {getRoleLabel(member.role)}
                        </span>
                        {member.department && (
                          <span
                            className={`text-[9px] px-1.5 py-0 rounded border ${
                              teamStyle
                                ? `${teamStyle.bgColor} ${teamStyle.textColor} ${teamStyle.borderColor}`
                                : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                            }`}
                          >
                            {member.department}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Modal Buat Topik Baru */}
      <Dialog open={createTopicOpen} onOpenChange={setCreateTopicOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Hash className="h-4 w-4 text-blue-600" />
              Buat Topik Diskusi Baru
            </DialogTitle>
            <DialogDescription className="text-xs">
              Semua anggota dapat melihat dan bergabung ke topik diskusi yang Anda buat.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateTopic} className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="topic-name" className="text-xs font-semibold">
                Nama Topik *
              </Label>
              <Input
                id="topic-name"
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="Contoh: Koordinasi Sensus Ekonomi 2026"
                maxLength={100}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="topic-desc" className="text-xs font-semibold">
                Deskripsi Singkat (Opsional)
              </Label>
              <Textarea
                id="topic-desc"
                value={newTopicDesc}
                onChange={(e) => setNewTopicDesc(e.target.value)}
                placeholder="Jelaskan tujuan atau bahasan utama topik ini..."
                rows={3}
                maxLength={500}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateTopicOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={creatingTopic || newTopicName.trim().length < 2}
                className="bg-gradient-to-r from-blue-600 to-purple-600 text-white"
              >
                {creatingTopic && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Buat Topik
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Tautkan SOP */}
      <SOPPickerDialog
        open={sopPickerOpen}
        onOpenChange={setSopPickerOpen}
        selectedSopId={attachedSop?.id}
        onSelect={(sop) => setAttachedSop(sop)}
      />

      {/* Modal Profil Anggota */}
      <MemberProfileDialog
        member={selectedProfile}
        open={profileOpen}
        onOpenChange={setProfileOpen}
        isSelf={selectedProfile?.id === currentUser?.id}
      />

      {/* Lightbox Preview Gambar */}
      <Dialog
        open={Boolean(lightboxImage)}
        onOpenChange={(open) => {
          if (!open) setLightboxImage(null);
        }}
      >
        <DialogContent className="max-w-3xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-sm font-semibold truncate">
                {lightboxImage?.name}
              </DialogTitle>
              {lightboxImage && (
                <a
                  href={lightboxImage.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh
                </a>
              )}
            </div>
          </DialogHeader>
          {lightboxImage && (
            <div className="flex items-center justify-center max-h-[75vh] overflow-auto rounded-lg bg-slate-100 dark:bg-slate-950 p-2">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
