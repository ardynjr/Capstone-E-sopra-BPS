import { ReactNode, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthService } from '@/lib/auth';
import { toast } from 'sonner';

interface ProtectedRouteProps {
  children: ReactNode;
  requiredRoles?: string[];
}

export default function ProtectedRoute({ children, requiredRoles }: ProtectedRouteProps) {
  const location = useLocation();
  const isAuthenticated = AuthService.isAuthenticated();
  const hasRequiredRole =
    !requiredRoles || requiredRoles.length === 0
      ? true
      : isAuthenticated && AuthService.hasRole(requiredRoles);

  useEffect(() => {
    if (isAuthenticated && requiredRoles && requiredRoles.length > 0 && !hasRequiredRole) {
      const currentUser = AuthService.getCurrentUser();
      toast.error(
        `Akses ditolak. Halaman ini hanya untuk: ${requiredRoles.join(', ')}`,
        { description: `Role Anda: ${currentUser?.role || 'Unknown'}` }
      );
    }
  }, [isAuthenticated, hasRequiredRole, requiredRoles]);

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!hasRequiredRole) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
