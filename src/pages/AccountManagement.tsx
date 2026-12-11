import { useState, useEffect, useMemo, useCallback } from "react";
import axios from "axios";
import { API_URL } from "@/lib/api";
import { AuthService } from "@/lib/auth";
import { notifyRealtimeUpdate } from "@/lib/realtime";
import { getPageCache, setPageCache } from "@/lib/pageCache";
import { DEPARTMENTS } from "@/lib/departments";
import { useSidebarLayout } from "@/context/SidebarContext";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  UserCog,
  UserPlus,
  Search,
  Pencil,
  KeyRound,
  Trash2,
  Users,
  ShieldCheck,
  UserCheck,
  UserX,
  Loader2,
  Eye,
  EyeOff,
  RefreshCw,
  FileSpreadsheet,
} from "lucide-react";
import { toast } from "sonner";
import { ImportUsersExcelDialog } from "@/components/accounts/ImportUsersExcelDialog";
import {
  getRoleBadgeClass,
  getRoleLabel,
  getTeamStyle,
} from "@/components/forum/types";

interface ManagedUser {
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "kepala_bagian" | "ketua_tim" | "staf";
  department?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  join_date?: string | null;
  last_login?: string | null;
  created_at?: string | null;
}

const DEPARTMENT_OPTIONS = Array.from(
  new Set([
    ...DEPARTMENTS,
    "Pimpinan",
    "Sistem Informasi",
    "SAKIP, ZI dan EPSS",
    "Humas, Pojok Statistik dan PSS",
  ])
);

const ROLE_OPTIONS: { value: ManagedUser["role"]; label: string }[] = [
  { value: "staf", label: "Staf" },
  { value: "ketua_tim", label: "Ketua Tim" },
  { value: "kepala_bagian", label: "Kepala Bagian" },
  { value: "admin", label: "Administrator" },
];

export default function AccountManagement() {
  const { collapsed } = useSidebarLayout();
  const currentUser = AuthService.getCurrentUser();
  const isSuperAdmin = currentUser?.role === "admin";

  const cachedUsers = getPageCache<ManagedUser[]>("users_list");
  const [users, setUsers] = useState<ManagedUser[]>(() => cachedUsers || []);
  const [loading, setLoading] = useState(() => !cachedUsers);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Modal Tambah / Edit Akun
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [submittingForm, setSubmittingForm] = useState(false);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [formState, setFormState] = useState({
    full_name: "",
    email: "",
    role: "staf" as ManagedUser["role"],
    department: "Umum",
    customDepartment: "",
    phone: "",
    join_date: "",
    password: "",
    is_active: true,
    clear_avatar: false,
  });

  // Modal Reset Password
  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  // Modal Konfirmasi Ubah Status, Hapus Akun, & Import Excel
  const [statusTarget, setStatusTarget] = useState<ManagedUser | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importExcelOpen, setImportExcelOpen] = useState(false);

  const getAuthHeaders = useCallback(() => {
    const token = AuthService.getToken();
    return token ? { Authorization: `Bearer ${token}` } : null;
  }, []);

  const fetchUsers = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        else setRefreshing(true);
        const headers = getAuthHeaders();
        if (!headers) return;
        const res = await axios.get(`${API_URL}/users`, { headers });
        const list = Array.isArray(res.data) ? res.data : [];
        setUsers(list);
        setPageCache("users_list", list);
      } catch (err: any) {
        toast.error(err.response?.data?.detail || "Gagal memuat daftar akun.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getAuthHeaders]
  );

  useEffect(() => {
    fetchUsers(Boolean(cachedUsers));
  }, [fetchUsers]);

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.is_active !== false).length;
    const inactive = total - active;
    const admins = users.filter(
      (u) => u.role === "admin" || u.role === "kepala_bagian"
    ).length;
    return { total, active, inactive, admins };
  }, [users]);

  const allDepartments = useMemo(() => {
    const set = new Set(DEPARTMENT_OPTIONS);
    users.forEach((u) => {
      if (u.department?.trim()) set.add(u.department.trim());
    });
    return Array.from(set);
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (deptFilter !== "all" && (u.department || "") !== deptFilter) return false;
      if (statusFilter === "active" && u.is_active === false) return false;
      if (statusFilter === "inactive" && u.is_active !== false) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department || "").toLowerCase().includes(q) ||
        (u.phone || "").toLowerCase().includes(q) ||
        getRoleLabel(u.role).toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, roleFilter, deptFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingUser(null);
    setShowCreatePassword(false);
    setFormState({
      full_name: "",
      email: "",
      role: "staf",
      department: "Umum",
      customDepartment: "",
      phone: "",
      join_date: new Date().toISOString().slice(0, 10),
      password: "",
      is_active: true,
      clear_avatar: false,
    });
    setFormOpen(true);
  };

  const openEditModal = (user: ManagedUser) => {
    setEditingUser(user);
    setShowCreatePassword(false);
    const dept = user.department?.trim() || "Umum";
    const inOptions = allDepartments.includes(dept);
    setFormState({
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      department: inOptions ? dept : "__custom__",
      customDepartment: inOptions ? "" : dept,
      phone: user.phone || "",
      join_date: user.join_date ? String(user.join_date).slice(0, 10) : "",
      password: "",
      is_active: user.is_active !== false,
      clear_avatar: false,
    });
    setFormOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = getAuthHeaders();
    if (!headers) return;

    const finalDept =
      formState.department === "__custom__"
        ? formState.customDepartment.trim()
        : formState.department;

    if (!formState.full_name.trim() || !formState.email.trim() || !finalDept) {
      toast.error("Nama lengkap, email, dan tim/bagian wajib diisi.");
      return;
    }

    if (!editingUser && formState.password.length < 6) {
      toast.error("Password awal minimal 6 karakter.");
      return;
    }

    if (editingUser && formState.password.length > 0 && formState.password.length < 6) {
      toast.error("Password baru minimal 6 karakter.");
      return;
    }

    try {
      setSubmittingForm(true);
      if (editingUser) {
        const payload: Record<string, any> = {
          full_name: formState.full_name.trim(),
          email: formState.email.trim().toLowerCase(),
          role: formState.role,
          department: finalDept,
          phone: formState.phone.trim(),
          join_date: formState.join_date || null,
          is_active: formState.is_active,
        };
        if (formState.password.length > 0) {
          payload.new_password = formState.password;
        }
        if (formState.clear_avatar) {
          payload.clear_avatar = true;
        }

        const res = await axios.put(
          `${API_URL}/users/${editingUser.id}`,
          payload,
          { headers }
        );
        const updated: ManagedUser = res.data.user;
        setUsers((prev) =>
          prev.map((u) => (u.id === updated.id ? updated : u))
        );
        if (updated.id === currentUser?.id) {
          try {
            const authRaw = localStorage.getItem("bps_sop_auth");
            if (authRaw) {
              const parsed = JSON.parse(authRaw);
              localStorage.setItem(
                "bps_sop_auth",
                JSON.stringify({ ...parsed, user: updated })
              );
              window.dispatchEvent(new Event("user-updated"));
            }
          } catch {}
        }
        notifyRealtimeUpdate("users_updated");
        toast.success(res.data.message || "Rincian akun berhasil diperbarui.");
      } else {
        const res = await axios.post(
          `${API_URL}/users`,
          {
            full_name: formState.full_name.trim(),
            email: formState.email.trim().toLowerCase(),
            password: formState.password,
            role: formState.role,
            department: finalDept,
            phone: formState.phone.trim(),
            join_date: formState.join_date || undefined,
            is_active: formState.is_active,
          },
          { headers }
        );
        const created: ManagedUser = res.data.user;
        setUsers((prev) => [created, ...prev]);
        notifyRealtimeUpdate("users_updated");
        toast.success(res.data.message || "Akun baru berhasil dibuat.");
      }
      setFormOpen(false);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menyimpan data akun.");
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return;
    const headers = getAuthHeaders();
    if (!headers) return;
    try {
      setTogglingStatus(true);
      const res = await axios.patch(
        `${API_URL}/users/${statusTarget.id}/status`,
        { is_active: statusTarget.is_active === false },
        { headers }
      );
      const updated: ManagedUser = res.data.user;
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      notifyRealtimeUpdate("users_updated");
      toast.success(res.data.message);
      setStatusTarget(null);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal mengubah status akun.");
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleOpenResetPassword = (user: ManagedUser) => {
    setResetTarget(user);
    setNewPassword("");
    setConfirmNewPassword("");
    setShowResetPassword(false);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      toast.error("Password baru minimal 6 karakter.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error("Konfirmasi password tidak cocok.");
      return;
    }

    try {
      setResettingPassword(true);
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.put(
        `${API_URL}/users/${resetTarget.id}/password`,
        { new_password: newPassword },
        { headers }
      );
      toast.success(res.data.message || "Password berhasil direset.");
      setResetTarget(null);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal mereset password.");
    } finally {
      setResettingPassword(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      const headers = getAuthHeaders();
      if (!headers) return;
      const res = await axios.delete(`${API_URL}/users/${deleteTarget.id}`, {
        headers,
      });
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      toast.success(res.data.message || "Akun berhasil dihapus.");
      setDeleteTarget(null);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Gagal menghapus akun.");
    } finally {
      setDeleting(false);
    }
  };

  const formatDateTime = (val?: string | null) => {
    if (!val) return "-";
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

  const canManageTarget = (target: ManagedUser) => {
    if (target.role === "admin" && !isSuperAdmin) return false;
    return true;
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex">
      <div className="fixed inset-0 pointer-events-none -z-10">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-200 dark:bg-blue-900 rounded-full mix-blend-multiply dark:mix-blend-normal blur-3xl opacity-40 dark:opacity-20 animate-blob" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-purple-200 dark:bg-purple-900 rounded-full mix-blend-multiply dark:mix-blend-normal blur-3xl opacity-40 dark:opacity-20 animate-blob animation-delay-2000" />
      </div>

      <Sidebar activeMenu="accounts" />

      <div
        className={`ml-0 ${
          collapsed ? "lg:ml-20" : "lg:ml-64"
        } flex-1 min-w-0 flex flex-col min-h-screen transition-all duration-300 ease-in-out`}
      >
        <Header />

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto space-y-5">
          {/* Header Halaman */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 bg-clip-text text-transparent flex items-center gap-2">
                <UserCog className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                Manajemen Akun Anggota
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                Kelola seluruh akun pegawai BPS Kota Surabaya: tambah akun, ubah hak akses, reset password, dan status aktif.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchUsers(true)}
                disabled={refreshing}
                className="h-9 bg-white/80 dark:bg-slate-800/80 gap-1.5"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setImportExcelOpen(true)}
                className="h-9 bg-white/90 dark:bg-slate-800/90 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 gap-1.5"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Import Excel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={openCreateModal}
                className="h-9 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white shadow-md gap-1.5"
              >
                <UserPlus className="h-4 w-4" />
                Tambah Akun Baru
              </Button>
            </div>
          </div>

          {/* Kartu Ringkasan Statistik */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="bg-white/90 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800 shadow-sm">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Total Akun</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
                    {stats.total}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <Users className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white/90 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800 shadow-sm">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Akun Aktif</p>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {stats.active}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <UserCheck className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white/90 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800 shadow-sm">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Nonaktif</p>
                  <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                    {stats.inactive}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <UserX className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white/90 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800 shadow-sm">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Admin & Pimpinan</p>
                  <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-0.5">
                    {stats.admins}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 flex items-center justify-center text-purple-600 dark:text-purple-400">
                  <ShieldCheck className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Filter & Tabel Anggota */}
          <Card className="bg-white/90 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800 shadow-lg">
            <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <CardTitle className="text-base font-bold text-slate-800 dark:text-white">
                  Daftar Akun ({filteredUsers.length})
                </CardTitle>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-center gap-2">
                  <div className="relative lg:w-64">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama, email, no HP..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>

                  <Select value={roleFilter} onValueChange={setRoleFilter}>
                    <SelectTrigger className="h-8 lg:w-36 text-xs">
                      <SelectValue placeholder="Semua Role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Semua Role</SelectItem>
                      {ROLE_OPTIONS.map((r) => (
                        <SelectItem key={r.value} value={r.value}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={deptFilter} onValueChange={setDeptFilter}>
                    <SelectTrigger className="h-8 lg:w-44 text-xs">
                      <SelectValue placeholder="Semua Tim" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Semua Tim</SelectItem>
                      {allDepartments.map((dept) => (
                        <SelectItem key={dept} value={dept}>
                          {dept}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="h-8 lg:w-32 text-xs">
                      <SelectValue placeholder="Semua Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Semua Status</SelectItem>
                      <SelectItem value="active">Aktif</SelectItem>
                      <SelectItem value="inactive">Nonaktif</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {loading ? (
                <div className="flex items-center justify-center py-12 text-sm text-slate-500 gap-2">
                  <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                  Memuat daftar akun...
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-12 text-sm text-slate-500">
                  Tidak ada akun yang cocok dengan filter pencarian.
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <Table className="min-w-[760px] md:min-w-0 md:table-fixed w-full">
                    <TableHeader>
                      <TableRow className="bg-slate-50/80 dark:bg-slate-800/50">
                        <TableHead className="w-[35%] pl-4 pr-2 text-xs font-bold">Anggota</TableHead>
                        <TableHead className="w-[13%] px-2 text-xs font-bold">Role</TableHead>
                        <TableHead className="w-[15%] px-2 text-xs font-bold">Tim / Bagian</TableHead>
                        <TableHead className="w-[13%] px-2 text-xs font-bold">Status</TableHead>
                        <TableHead className="w-[24%] pl-2 pr-4 text-xs font-bold text-right">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === currentUser?.id;
                        const isActive = u.is_active !== false;
                        const teamStyle = getTeamStyle(u.department);
                        const manageable = canManageTarget(u);

                        return (
                          <TableRow key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <TableCell className="py-3 pl-4 pr-2 overflow-hidden">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar className="h-9 w-9 border border-slate-200 dark:border-slate-700 shrink-0">
                                  <AvatarImage
                                    src={u.avatar_url?.trim() || undefined}
                                    alt={u.full_name}
                                  />
                                  <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white text-xs font-bold">
                                    {u.full_name?.charAt(0).toUpperCase() || "?"}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {u.full_name}
                                    </p>
                                    {isSelf && (
                                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 shrink-0">
                                        Anda
                                      </Badge>
                                    )}
                                  </div>
                                  <p
                                    className="text-xs text-slate-500 dark:text-slate-400 truncate"
                                    title={`${u.email}${u.phone ? ` • ${u.phone}` : ""}`}
                                  >
                                    {u.email}
                                    {u.phone ? ` • ${u.phone}` : ""}
                                  </p>
                                  {u.last_login && (
                                    <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                      Login terakhir: {formatDateTime(u.last_login)}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </TableCell>

                            <TableCell className="py-3 px-2 overflow-hidden">
                              <Badge
                                variant="outline"
                                className={`max-w-full truncate text-[11px] font-medium whitespace-nowrap ${getRoleBadgeClass(
                                  u.role
                                )}`}
                              >
                                {getRoleLabel(u.role)}
                              </Badge>
                            </TableCell>

                            <TableCell className="py-3 px-2 overflow-hidden">
                              {u.department ? (
                                <Badge
                                  variant="outline"
                                  title={u.department}
                                  className={`max-w-full truncate inline-block align-middle text-[11px] whitespace-nowrap ${
                                    teamStyle
                                      ? `${teamStyle.bgColor} ${teamStyle.textColor} ${teamStyle.borderColor}`
                                      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  {u.department}
                                </Badge>
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                            </TableCell>

                            <TableCell className="py-3 px-2">
                              <div className="flex items-center gap-1.5">
                                <Switch
                                  checked={isActive}
                                  disabled={isSelf || !manageable}
                                  onCheckedChange={() => setStatusTarget(u)}
                                  title={
                                    isSelf
                                      ? "Tidak bisa menonaktifkan akun sendiri"
                                      : isActive
                                      ? "Nonaktifkan akun"
                                      : "Aktifkan akun"
                                  }
                                />
                                <span
                                  className={`text-xs font-medium whitespace-nowrap ${
                                    isActive
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {isActive ? "Aktif" : "Nonaktif"}
                                </span>
                              </div>
                            </TableCell>

                            <TableCell className="py-3 pl-2 pr-4 text-right">
                              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={!manageable}
                                  onClick={() => openEditModal(u)}
                                  className="h-7 px-2 text-xs text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800/70 hover:bg-blue-50 dark:hover:bg-blue-950/40 gap-1"
                                  title="Edit rincian akun"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Edit
                                </Button>

                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={!manageable}
                                  onClick={() => handleOpenResetPassword(u)}
                                  className="h-7 w-7 p-0 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/70 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                                  title="Reset password cepat"
                                >
                                  <KeyRound className="h-3 w-3" />
                                </Button>

                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isSelf || !manageable}
                                  onClick={() => setDeleteTarget(u)}
                                  className="h-7 px-2 text-xs text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/70 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 gap-1"
                                  title={
                                    isSelf
                                      ? "Tidak dapat menghapus akun sendiri"
                                      : "Hapus akun"
                                  }
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Hapus
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </main>

        <Footer />
      </div>

      {/* Modal Tambah / Edit Akun */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              {editingUser ? (
                <>
                  <Pencil className="h-4 w-4 text-blue-600" />
                  Edit Akun Anggota
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4 text-blue-600" />
                  Tambah Akun Anggota Baru
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingUser
                ? "Perbarui informasi profil, role, tim, atau status aktif akun ini."
                : "Buat akun baru untuk pegawai agar dapat login ke sistem E-SOPRA."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitForm} className="space-y-3.5 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="acc-name" className="text-xs font-semibold">
                  Nama Lengkap *
                </Label>
                <Input
                  id="acc-name"
                  value={formState.full_name}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, full_name: e.target.value }))
                  }
                  placeholder="Contoh: Budi Santoso"
                  required
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="acc-email" className="text-xs font-semibold">
                  Email BPS *
                </Label>
                <Input
                  id="acc-email"
                  type="email"
                  value={formState.email}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="nama@bps-surabaya.go.id"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Role / Hak Akses *</Label>
                <Select
                  value={formState.role}
                  onValueChange={(val) =>
                    setFormState((p) => ({
                      ...p,
                      role: val as ManagedUser["role"],
                    }))
                  }
                  disabled={editingUser?.id === currentUser?.id}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_OPTIONS.filter(
                      (r) => r.value !== "admin" || isSuperAdmin
                    ).map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Tim / Bagian *</Label>
                <Select
                  value={formState.department}
                  onValueChange={(val) =>
                    setFormState((p) => ({ ...p, department: val }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {allDepartments.map((dept) => (
                      <SelectItem key={dept} value={dept}>
                        {dept}
                      </SelectItem>
                    ))}
                    <SelectItem value="__custom__">+ Lainnya (ketik manual)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {formState.department === "__custom__" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold">Nama Tim / Bagian Lainnya *</Label>
                  <Input
                    value={formState.customDepartment}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, customDepartment: e.target.value }))
                    }
                    placeholder="Masukkan nama tim/bagian..."
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="acc-phone" className="text-xs font-semibold">
                  No. Telepon / WA (Opsional)
                </Label>
                <Input
                  id="acc-phone"
                  value={formState.phone}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder="08xx-xxxx-xxxx"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="acc-join-date" className="text-xs font-semibold">
                  Tanggal Bergabung
                </Label>
                <Input
                  id="acc-join-date"
                  type="date"
                  value={formState.join_date}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, join_date: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="acc-pass" className="text-xs font-semibold">
                  {editingUser
                    ? "Password Baru (Opsional — kosongkan jika tidak ingin mengubah)"
                    : "Password Awal * (minimal 6 karakter)"}
                </Label>
                <div className="relative">
                  <Input
                    id="acc-pass"
                    type={showCreatePassword ? "text" : "password"}
                    value={formState.password}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, password: e.target.value }))
                    }
                    placeholder={
                      editingUser
                        ? "Isi password baru jika ingin mengganti password..."
                        : "Masukkan password awal..."
                    }
                    className="pr-10"
                    required={!editingUser}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showCreatePassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {editingUser && editingUser.avatar_url && (
                <div className="sm:col-span-2 flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={editingUser.avatar_url} alt={editingUser.full_name} />
                      <AvatarFallback>{editingUser.full_name.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Foto Profil Terpasang
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Centang jika ingin menghapus foto profil akun ini.
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={formState.clear_avatar}
                    onCheckedChange={(checked) =>
                      setFormState((p) => ({ ...p, clear_avatar: checked }))
                    }
                  />
                </div>
              )}

              <div className="sm:col-span-2 flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Status Akun Aktif
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Akun nonaktif tidak dapat login ke sistem.
                  </p>
                </div>
                <Switch
                  checked={formState.is_active}
                  disabled={editingUser?.id === currentUser?.id}
                  onCheckedChange={(checked) =>
                    setFormState((p) => ({ ...p, is_active: checked }))
                  }
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={submittingForm}
                className="bg-gradient-to-r from-blue-600 to-purple-600 text-white"
              >
                {submittingForm && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                {editingUser ? "Simpan Perubahan" : "Buat Akun"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Reset Password */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <KeyRound className="h-4 w-4 text-amber-600" />
              Reset Password Akun
            </DialogTitle>
            <DialogDescription className="text-xs">
              Atur ulang password untuk{" "}
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {resetTarget?.full_name}
              </span>{" "}
              ({resetTarget?.email}).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Password Baru *</Label>
              <div className="relative">
                <Input
                  type={showResetPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showResetPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Konfirmasi Password Baru *</Label>
              <Input
                type={showResetPassword ? "text" : "password"}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Ulangi password baru"
                required
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={resettingPassword}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {resettingPassword && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                Simpan Password Baru
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Aktifkan / Nonaktifkan Akun */}
      <AlertDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusTarget(null);
        }}
      >
        <AlertDialogContent className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {statusTarget?.is_active === false
                ? "Aktifkan Akun Anggota?"
                : "Nonaktifkan Akun Anggota?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget?.is_active === false ? (
                <>
                  Akun{" "}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {statusTarget?.full_name} ({statusTarget?.email})
                  </span>{" "}
                  akan diaktifkan kembali agar dapat login ke sistem.
                </>
              ) : (
                <>
                  Akun{" "}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {statusTarget?.full_name} ({statusTarget?.email})
                  </span>{" "}
                  akan dinonaktifkan dan tidak dapat login sebelum diaktifkan kembali.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={togglingStatus}>Batal</AlertDialogCancel>
            <Button
              type="button"
              onClick={handleConfirmToggleStatus}
              disabled={togglingStatus}
              className={
                statusTarget?.is_active === false
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-amber-600 hover:bg-amber-700 text-white"
              }
            >
              {togglingStatus && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {statusTarget?.is_active === false ? "Ya, Aktifkan" : "Ya, Nonaktifkan"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Konfirmasi Hapus Akun */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Akun Anggota?</AlertDialogTitle>
            <AlertDialogDescription>
              Anda akan menghapus akun{" "}
              <span className="font-semibold text-slate-900 dark:text-white">
                {deleteTarget?.full_name} ({deleteTarget?.email})
              </span>
              . Tindakan ini tidak dapat dibatalkan. Jika akun memiliki riwayat SOP, sebaiknya gunakan fitur Nonaktifkan Akun.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Batal</AlertDialogCancel>
            <Button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleting && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Ya, Hapus Akun
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal Import Akun Massal via Excel */}
      <ImportUsersExcelDialog
        open={importExcelOpen}
        onOpenChange={setImportExcelOpen}
        onImported={(createdUsers) => {
          if (createdUsers.length > 0) {
            setUsers((prev) => {
              const merged = [...createdUsers, ...prev];
              setPageCache("users_list", merged);
              return merged;
            });
            notifyRealtimeUpdate("users_updated");
          } else {
            fetchUsers(true);
          }
        }}
      />
    </div>
  );
}
