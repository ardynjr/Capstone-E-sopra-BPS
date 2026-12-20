import { useState, useEffect, useCallback } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { AuthService } from "@/lib/auth";
import { useRealtimeSubscription } from "@/lib/realtime";
import { useSidebarLayout } from "@/context/SidebarContext";
import {
  LayoutDashboard,
  FileText,
  Plus,
  History,
  Settings,
  Activity,
  X,
  Sparkles,
  MessagesSquare,
  UserCog,
  ChevronLeft,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import axios from "axios";

import { API_URL } from "@/lib/api";

interface SidebarProps {
  activeMenu?: string;
}

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  department?: string;
  avatar_url?: string;
}

function normalizeCachedUser(raw: any): User | null {
  if (!raw || !raw.id) return null;
  return {
    id: raw.id,
    email: raw.email || "",
    full_name: raw.full_name || raw.fullName || "",
    role: raw.role || "staf",
    department: raw.department || "",
    avatar_url: raw.avatar_url || raw.avatarUrl || "",
  };
}

export default function Sidebar({ activeMenu }: SidebarProps) {
  const location = useLocation();
  const { collapsed, toggleCollapsed, forumUnread, setForumUnread } = useSidebarLayout();
  const [user, setUser] = useState<User | null>(() =>
    normalizeCachedUser(AuthService.getCurrentUser())
  );
  const [loading, setLoading] = useState(() => !AuthService.getCurrentUser());
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toggleHovered, setToggleHovered] = useState(false);

  // 📱 Listen to mobile drawer events
  useEffect(() => {
    const handleToggle = () => setMobileOpen(prev => !prev);
    const handleClose = () => setMobileOpen(false);

    window.addEventListener('toggle-mobile-sidebar', handleToggle);
    window.addEventListener('close-mobile-sidebar', handleClose);
    return () => {
      window.removeEventListener('toggle-mobile-sidebar', handleToggle);
      window.removeEventListener('close-mobile-sidebar', handleClose);
    };
  }, []);

  // Kunci scroll halaman utama saat drawer sidebar mobile terbuka
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  // Tutup sidebar otomatis saat berpindah halaman
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // ✅ Fetch user data from backend
  useEffect(() => {
    loadUserData();
  }, []);

  const loadForumUnread = useCallback(async () => {
    try {
      const token = AuthService.getToken();
      if (!token) return;
      const response = await axios.get(`${API_URL}/forum/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (typeof response.data === "object" && response.data !== null) {
        setForumUnread(Number(response.data.total_unread || 0));
      }
    } catch {
      // Abaikan jika static hosting / belum terhubung backend
    }
  }, [setForumUnread]);

  useEffect(() => {
    loadForumUnread();
  }, [loadForumUnread]);

  useRealtimeSubscription(loadForumUnread, 5000);

  const loadUserData = async () => {
    try {
      const token = AuthService.getToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const response = await axios.get(`${API_URL}/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (typeof response.data === 'string' && response.data.includes('<html')) {
        throw new Error('STATIC_HOSTING_FALLBACK');
      }

      setUser(response.data);
      setLoading(false);
    } catch (error: any) {
      const isStatic = error.message === 'STATIC_HOSTING_FALLBACK' || error.response?.status === 404;
      
      if (isStatic) {
        const currentUser = AuthService.getCurrentUser() as User;
        setUser(currentUser);
        setLoading(false);
        return;
      }

      console.error("Error loading user:", error);
      if (error.response?.status === 401) {
        AuthService.logout();
        window.location.href = "/login";
      }
      setLoading(false);
    }
  };

  const menuItems = [
    {
      id: "dashboard",
      label: "Dashboard Utama",
      icon: LayoutDashboard,
      href: "/",
      roles: ["admin", "kepala_bagian", "ketua_tim", "staf"],
    },
    {
      id: "management",
      label: "Manajemen SOP",
      icon: FileText,
      href: "/management",
      roles: ["admin", "kepala_bagian", "ketua_tim", "staf"],
    },
    {
      id: "ai-assistant",
      label: "Asisten AI",
      icon: Sparkles,
      href: "/ai",
      roles: ["admin", "kepala_bagian", "ketua_tim", "staf"],
    },
    {
      id: "chat-forum",
      label: "Chat Forum",
      icon: MessagesSquare,
      href: "/forum",
      roles: ["admin", "kepala_bagian", "ketua_tim", "staf"],
    },

    {
      id: "settings",
      label: "Pengaturan",
      icon: Settings,
      href: "/settings",
      roles: ["admin", "kepala_bagian", "ketua_tim", "staf"],
    },
    {
      id: "accounts",
      label: "Manajemen Akun",
      icon: UserCog,
      href: "/accounts",
      roles: ["admin", "kepala_bagian"],
    },
  ];

  // ✅ Filter menu berdasarkan role user
  const filteredMenuItems = user 
    ? menuItems.filter((item) => item.roles.includes(user.role))
    : menuItems;

  // ✅ Check if current path is active
  const isActive = (href: string, id: string) => {
    // Jika ada activeMenu prop, prioritaskan itu
    if (activeMenu) {
      return activeMenu === id;
    }
    
    // Jika tidak, gunakan location pathname
    if (href === "/dashboard") {
      return location.pathname === "/" || location.pathname === "/dashboard";
    }
    return location.pathname.startsWith(href);
  };

  // ✅ Get role display label
  const getRoleLabel = (role: string) => {
    const roles: Record<string, string> = {
      admin: "Administrator",
      kepala_bagian: "Kepala Bagian",
      ketua_tim: "Ketua Tim",
      staf: "Staf",
    };
    return roles[role] || role;
  };

  return (
    <>
      {/* 📱 Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-[55] lg:hidden transition-opacity duration-200"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed top-0 left-0 h-[100dvh] lg:h-screen w-64 max-w-[82vw] bg-white dark:bg-[#090e18] shadow-2xl lg:shadow-lg border-r flex flex-col z-[60] lg:z-40 isolate overflow-visible transition-transform lg:transition-all duration-300 ease-in-out",
          toggleHovered
            ? "border-indigo-500/60 dark:border-indigo-500/50"
            : "border-gray-200 dark:border-slate-800",
          collapsed ? "lg:w-20" : "lg:w-64",
          mobileOpen
            ? "translate-x-0 pointer-events-auto"
            : "-translate-x-full pointer-events-none lg:pointer-events-auto lg:translate-x-0"
        )}
      >
        <div className="relative flex flex-col h-full w-full overflow-visible">
          {/* 🔘 Floating Toggle Button di Garis Perbatasan Kanan Sidebar (Desktop) */}
          <button
            type="button"
            onClick={toggleCollapsed}
            onMouseEnter={() => setToggleHovered(true)}
            onMouseLeave={() => setToggleHovered(false)}
            aria-label={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
            title={collapsed ? "Perluas Sidebar" : "Sembunyikan Teks Sidebar"}
            className="hidden lg:flex items-center justify-center absolute -right-3.5 top-7 z-40 w-7 h-7 rounded-full bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white border-2 border-white dark:border-slate-900 shadow-md shadow-purple-500/30 hover:scale-110 transition-all duration-200"
          >
            <ChevronLeft
              className={cn(
                "h-3.5 w-3.5 stroke-[2.5] transition-transform duration-200",
                collapsed && "rotate-180"
              )}
            />
          </button>

          {/* 🔷 Logo */}
        <div
          className={cn(
            "h-20 px-6 border-b border-gray-200 dark:border-slate-800 bg-gradient-to-r from-blue-50 to-purple-50 dark:from-slate-900 dark:to-slate-900 flex items-center justify-between transition-all duration-200",
            collapsed && "lg:px-2 lg:justify-center"
          )}
        >
          <div className={cn("flex items-center space-x-3", collapsed && "lg:space-x-0")}>
            <img
              src="/bps-logo.svg"
              onError={(e) => {
                e.currentTarget.src = "https://upload.wikimedia.org/wikipedia/commons/thumb/2/28/Lambang_Badan_Pusat_Statistik_%28BPS%29_Indonesia.svg/1200px-Lambang_Badan_Pusat_Statistik_%28BPS%29_Indonesia.svg.png";
              }}
              alt="Logo BPS"
              title="SOP BPS Kota Surabaya"
              className="h-10 w-10 object-contain drop-shadow-md shrink-0"
            />
            <div className={cn(collapsed && "lg:hidden")}>
              <h2 className="text-lg font-bold bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 bg-clip-text text-transparent leading-tight">
                SOP BPS
              </h2>
              <p className="text-sm text-gray-600 dark:text-slate-400">Kota Surabaya</p>
            </div>
          </div>
          {/* ❌ Tombol Tutup pada Layar Mobile */}
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-200 dark:hover:bg-slate-800 transition-colors"
            aria-label="Tutup Menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 📋 Navigasi Menu */}
        <nav
          className={cn(
            "flex-1 overflow-y-auto p-4 scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-slate-700 scrollbar-track-transparent",
            collapsed && "lg:px-2.5"
          )}
        >
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filteredMenuItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href, item.id);

                return (
                  <li key={item.id}>
                    <Link
                      to={item.href}
                      title={item.label}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "relative flex items-center justify-between px-4 py-3 text-sm font-medium rounded-xl transition-all duration-200",
                        collapsed && "lg:justify-center lg:px-0 lg:py-3",
                        active
                          ? "bg-gradient-to-r from-blue-500 to-purple-600 text-white shadow-md shadow-blue-500/25"
                          : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white active:scale-[0.98]"
                      )}
                    >
                      <div className={cn("flex items-center space-x-3", collapsed && "lg:space-x-0")}>
                        <Icon
                          className={cn(
                            "h-5 w-5 transition-transform shrink-0",
                            active ? "text-white scale-110" : "text-slate-500 dark:text-slate-400"
                          )}
                        />
                        <span className={cn("font-medium truncate", collapsed && "lg:hidden")}>
                          {item.label}
                        </span>
                      </div>
                      {item.id === "chat-forum" && forumUnread > 0 && (
                        <span
                          className={cn(
                            "ml-2 px-1.5 py-0.5 min-w-[20px] text-center rounded-full text-[11px] font-bold leading-none",
                            collapsed && "lg:ml-0 lg:absolute lg:top-1.5 lg:right-1.5 lg:min-w-[16px] lg:px-1 lg:text-[9px]",
                            active
                              ? "bg-white text-blue-600"
                              : "bg-blue-600 text-white"
                          )}
                        >
                          {forumUnread > 99 ? "99+" : forumUnread}
                        </span>
                      )}
                    </Link>
                  </li>
                );
            })}
          </ul>
        )}
      </nav>

      {/* 👤 User Info di Bawah (Kiri Bawah) */}
      {user && (
        <div
          className={cn(
            "p-4 border-t border-gray-200 dark:border-slate-800 bg-gradient-to-r from-gray-50 to-blue-50/40 dark:from-slate-900 dark:to-slate-900",
            collapsed && "lg:p-2.5"
          )}
        >
          <div
            title={
              collapsed
                ? `${user.full_name} • ${getRoleLabel(user.role)}${
                    user.department ? ` (${user.department})` : ""
                  }`
                : undefined
            }
            className={cn(
              "flex items-center space-x-3 p-3 rounded-xl bg-white dark:bg-slate-800/90 shadow-sm border border-gray-200/80 dark:border-slate-700/80",
              collapsed && "lg:justify-center lg:space-x-0 lg:p-2"
            )}
          >
            <Avatar className="h-10 w-10 border-2 border-blue-400/40 shadow-sm shrink-0">
              <AvatarImage src={user.avatar_url?.trim() || undefined} alt={user.full_name} />
              <AvatarFallback className="bg-gradient-to-br from-blue-500 to-purple-600 text-white font-bold text-sm">
                {user.full_name?.charAt(0).toUpperCase() || "?"}
              </AvatarFallback>
            </Avatar>
            <div className={cn("flex flex-col min-w-0 flex-1", collapsed && "lg:hidden")}>
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {user.full_name}
              </p>
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                {getRoleLabel(user.role)}
              </p>
              {user.department && (
                <p className="text-[11px] text-slate-500 dark:text-slate-300 font-medium truncate" title={user.department}>
                  {user.department}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ✅ Loading state untuk user info */}
      {loading && (
        <div className={cn("p-4 border-t border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900", collapsed && "lg:p-2.5")}>
          <div className={cn("flex items-center space-x-3 p-3 rounded-xl bg-white dark:bg-slate-800 animate-pulse", collapsed && "lg:justify-center lg:space-x-0 lg:p-2")}>
            <div className="h-10 w-10 bg-gray-200 dark:bg-slate-700 rounded-full shrink-0"></div>
            <div className={cn("flex-1 space-y-2", collapsed && "lg:hidden")}>
              <div className="h-3 bg-gray-200 dark:bg-slate-700 rounded w-3/4"></div>
              <div className="h-2 bg-gray-200 dark:bg-slate-700 rounded w-1/2"></div>
            </div>
          </div>
        </div>
      )}
        </div>
    </aside>
    </>
  );
}