import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { getDefaultHomeRoute, useAuth } from "@/stores/authStore";
import type { UserRole } from "@/types/api";

function AuthBootstrapScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-6 text-center shadow-xs">
        <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">Đang khôi phục phiên làm việc</p>
          <p className="text-xs text-muted-foreground">
            Vui lòng đợi trong giây lát khi hệ thống xác thực tài khoản...
          </p>
        </div>
      </div>
    </div>
  );
}

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  children?: React.ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthBootstrapScreen />;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDefaultHomeRoute(user.role)} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function GuestOnlyRoute({ children }: { children?: React.ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <AuthBootstrapScreen />;
  }

  if (isAuthenticated && user) {
    return <Navigate to={getDefaultHomeRoute(user.role)} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
