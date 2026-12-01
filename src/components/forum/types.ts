import { API_URL } from "@/lib/api";
import { BPS_TEAMS } from "@/lib/departments";

export interface ForumMember {
  id: string;
  full_name: string;
  email: string;
  role: string;
  department?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  is_active?: boolean;
  join_date?: string | null;
  last_login?: string | null;
}

export interface ForumSOPRef {
  id: string;
  code: string;
  title: string;
  department: string;
  status: string;
  approval_status: string;
  version?: number;
  is_manual?: boolean;
  file_url?: string | null;
}

export interface ForumReplyRef {
  id: string;
  user_id: string;
  content: string;
  attachment_name?: string | null;
  sop_id?: string | null;
  is_deleted: boolean;
  created_at: string;
  sender?: {
    id: string;
    full_name: string;
    role: string;
    department?: string | null;
    avatar_url?: string | null;
  } | null;
}

export interface ForumMessageItem {
  id: string;
  channel_id: string;
  user_id: string;
  content: string;
  reply_to_id?: string | null;
  sop_id?: string | null;
  attachment_id?: string | null;
  attachment_name?: string | null;
  attachment_mime?: string | null;
  attachment_size?: number | null;
  is_edited: boolean;
  edited_at?: string | null;
  is_deleted: boolean;
  created_at: string;
  updated_at?: string;
  sender?: ForumMember | null;
  replyTo?: ForumReplyRef | null;
  sop?: ForumSOPRef | null;
}

export interface ForumChannelItem {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  type: "general" | "team" | "topic";
  department?: string | null;
  created_by?: string | null;
  last_message_at: string;
  unread_count: number;
  message_count: number;
  creator?: {
    id: string;
    full_name: string;
    role: string;
    department?: string | null;
  } | null;
  last_message?: {
    id: string;
    content: string;
    attachment_name?: string | null;
    sop_id?: string | null;
    created_at: string;
    sender_name: string;
  } | null;
}

export function getRoleLabel(role?: string | null): string {
  const roles: Record<string, string> = {
    admin: "Administrator",
    kepala_bagian: "Kepala Bagian",
    ketua_tim: "Ketua Tim",
    staf: "Staf",
  };
  return (role && roles[role]) || role || "Anggota";
}

export function getRoleBadgeClass(role?: string | null): string {
  switch (role) {
    case "admin":
      return "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800";
    case "kepala_bagian":
      return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800";
    case "ketua_tim":
      return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
  }
}

export function getTeamStyle(department?: string | null) {
  if (!department) return null;
  return (
    BPS_TEAMS.find((t) => t.name.toLowerCase() === department.toLowerCase()) ||
    null
  );
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMessageTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export function formatDateGroupLabel(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - msgDay.getTime()) / 86400000);
  if (diffDays === 0) return "Hari Ini";
  if (diffDays === 1) return "Kemarin";
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatChannelPreviewTime(dateStr?: string | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

export function getForumAttachmentUrl(
  attachmentId: string,
  token: string | null,
  download = false
): string {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  if (download) params.set("download", "1");
  const qs = params.toString();
  return `${API_URL}/forum/attachments/${attachmentId}${qs ? `?${qs}` : ""}`;
}
