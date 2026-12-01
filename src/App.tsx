import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { SidebarProvider } from './context/SidebarContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Index from './pages/Index';
import Management from './pages/Management';
import CreateSOP from './pages/CreateSOP';
import Revision from './pages/Revision';
import Settings from './pages/Settings';
import AccountManagement from './pages/AccountManagement';
import NotFound from './pages/NotFound';
import EditPDF from './pages/EditPDF';
import EditSOP from './pages/EditSOP'; // ✅ halaman baru untuk edit metadata + PDF
import AIAssistant from './pages/AIAssistant';
import ChatForum from './pages/ChatForum';

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <SidebarProvider>
      <TooltipProvider>
        <Toaster richColors position="top-right" />
        <BrowserRouter>
          <Routes>
          {/* 🔐 Halaman autentikasi (hanya login) */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Navigate to="/login" replace />} />

          {/* 🏠 Dashboard utama */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Index />
              </ProtectedRoute>
            }
          />

          {/* 📄 Manajemen SOP */}
          <Route
            path="/management"
            element={
              <ProtectedRoute>
                <Management />
              </ProtectedRoute>
            }
          />

          {/* ➕ Buat SOP Baru */}
          <Route
            path="/create"
            element={
              <ProtectedRoute>
                <CreateSOP />
              </ProtectedRoute>
            }
          />

          {/* ✏️ Edit SOP (metadata, flowchart & PDF) */}
          <Route
            path="/edit/:id"
            element={
              <ProtectedRoute>
                <EditSOP />
              </ProtectedRoute>
            }
          />

          {/* 📝 Edit PDF langsung (opsional) */}
          <Route
            path="/edit-pdf/:id"
            element={
              <ProtectedRoute requiredRoles={['admin', 'kepala_bagian']}>
                <EditPDF />
              </ProtectedRoute>
            }
          />

          {/* 🧾 Halaman Revisi */}
          <Route
            path="/revision"
            element={
              <ProtectedRoute requiredRoles={['admin', 'kepala_bagian', 'ketua_tim', 'staf']}>
                <Revision />
              </ProtectedRoute>
            }
          />

          {/* 🤖 Asisten AI SOP */}
          <Route
            path="/ai"
            element={
              <ProtectedRoute>
                <AIAssistant />
              </ProtectedRoute>
            }
          />

          {/* 💬 Chat Forum Anggota */}
          <Route
            path="/forum"
            element={
              <ProtectedRoute>
                <ChatForum />
              </ProtectedRoute>
            }
          />

          {/* ⚙️ Pengaturan */}
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <Settings />
              </ProtectedRoute>
            }
          />

          {/* 👥 Manajemen Akun (Admin / Kepala Bagian) */}
          <Route
            path="/accounts"
            element={
              <ProtectedRoute requiredRoles={['admin', 'kepala_bagian']}>
                <AccountManagement />
              </ProtectedRoute>
            }
          />

          {/* 🚫 Halaman tidak ditemukan */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
    </SidebarProvider>
  </ThemeProvider>
</QueryClientProvider>
);

export default App;
