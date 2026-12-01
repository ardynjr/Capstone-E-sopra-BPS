import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Mail,
  Phone,
  Building2,
  Calendar,
  Clock,
  Copy,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  ForumMember,
  getRoleBadgeClass,
  getRoleLabel,
  getTeamStyle,
} from "./types";

interface MemberProfileDialogProps {
  member: ForumMember | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSelf?: boolean;
}

export function MemberProfileDialog({
  member,
  open,
  onOpenChange,
  isSelf = false,
}: MemberProfileDialogProps) {
  if (!member) return null;

  const teamStyle = getTeamStyle(member.department);

  const formatDate = (val?: string | null) => {
    if (!val) return "-";
    const d = new Date(val);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  const formatLastLogin = (val?: string | null) => {
    if (!val) return "Belum tercatat";
    const d = new Date(val);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(member.email);
      toast.success("Email anggota disalin");
    } catch {
      toast.error("Gagal menyalin email");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">Profil Anggota</DialogTitle>
          <DialogDescription className="text-xs">
            Informasi akun anggota BPS Kota Surabaya
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <div className="flex items-center gap-4 p-4 rounded-xl bg-gradient-to-r from-blue-50/90 to-purple-50/90 dark:from-slate-800/80 dark:to-slate-800/40 border border-slate-200/80 dark:border-slate-700/70">
            <Avatar className="h-16 w-16 border-2 border-white dark:border-slate-700 shadow-md shrink-0">
              <AvatarImage src={member.avatar_url || undefined} alt={member.full_name} />
              <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white text-xl font-bold">
                {member.full_name?.charAt(0).toUpperCase() || "?"}
              </AvatarFallback>
            </Avatar>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-bold text-base text-slate-900 dark:text-white truncate">
                  {member.full_name}
                </h3>
                {isSelf && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    Anda
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className={`text-[11px] font-medium ${getRoleBadgeClass(member.role)}`}
                >
                  <ShieldCheck className="h-3 w-3 mr-1" />
                  {getRoleLabel(member.role)}
                </Badge>

                {member.department && (
                  <Badge
                    variant="outline"
                    className={`text-[11px] font-medium ${
                      teamStyle
                        ? `${teamStyle.bgColor} ${teamStyle.textColor} ${teamStyle.borderColor}`
                        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {member.department}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <Mail className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Email</p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {member.email}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCopyEmail}
                className="h-7 px-2 text-xs shrink-0"
                title="Salin email"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <Building2 className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Tim / Bagian</p>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {member.department || "Belum diatur"}
                </p>
              </div>
            </div>

            {member.phone && (
              <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <Phone className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">No. Telepon / WA</p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {member.phone}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <Calendar className="h-4 w-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Bergabung</p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {formatDate(member.join_date)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <Clock className="h-4 w-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Login Terakhir</p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {formatLastLogin(member.last_login)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
