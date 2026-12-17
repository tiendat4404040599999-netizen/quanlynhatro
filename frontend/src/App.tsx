import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { GuestOnlyRoute, ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageSkeleton, ToastProvider } from "@/components/common";
import { AdminLayout } from "@/layouts/AdminLayout";
import { SystemShellLayout } from "@/layouts/SystemShellLayout";
import { TenantLayout } from "@/layouts/TenantLayout";
import { LoginPage } from "@/pages/LoginPage";
import { AuthProvider, getDefaultHomeRoute, useAuth } from "@/stores/authStore";

const ForgotPasswordPage = lazy(() =>
  import("@/pages/ForgotPasswordPage").then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import("@/pages/ResetPasswordPage").then((m) => ({ default: m.ResetPasswordPage })),
);
const NotFoundPage = lazy(() =>
  import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);

const DashboardPage = lazy(() =>
  import("@/pages/admin/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const PropertiesRoomsPage = lazy(() =>
  import("@/pages/admin/PropertiesRoomsPage").then((m) => ({ default: m.PropertiesRoomsPage })),
);
const TenantsPage = lazy(() =>
  import("@/pages/admin/TenantsPage").then((m) => ({ default: m.TenantsPage })),
);
const ContractsPage = lazy(() =>
  import("@/pages/admin/ContractsPage").then((m) => ({ default: m.ContractsPage })),
);
const AssetsPage = lazy(() =>
  import("@/pages/admin/AssetsPage").then((m) => ({ default: m.AssetsPage })),
);
const UtilitiesPage = lazy(() =>
  import("@/pages/admin/UtilitiesPage").then((m) => ({ default: m.UtilitiesPage })),
);
const InvoicesPage = lazy(() =>
  import("@/pages/admin/InvoicesPage").then((m) => ({ default: m.InvoicesPage })),
);
const ExpensesPage = lazy(() =>
  import("@/pages/admin/ExpensesPage").then((m) => ({ default: m.ExpensesPage })),
);
const AdminTicketsPage = lazy(() =>
  import("@/pages/admin/AdminTicketsPage").then((m) => ({ default: m.AdminTicketsPage })),
);
const StaffPage = lazy(() =>
  import("@/pages/admin/StaffPage").then((m) => ({ default: m.StaffPage })),
);
const AuditLogPage = lazy(() =>
  import("@/pages/admin/AuditLogPage").then((m) => ({ default: m.AuditLogPage })),
);
const SystemHealthPage = lazy(() =>
  import("@/pages/admin/SystemHealthPage").then((m) => ({ default: m.SystemHealthPage })),
);

const TenantHomePage = lazy(() =>
  import("@/pages/tenant/TenantHomePage").then((m) => ({ default: m.TenantHomePage })),
);
const TenantInvoicesPage = lazy(() =>
  import("@/pages/tenant/TenantInvoicesPage").then((m) => ({ default: m.TenantInvoicesPage })),
);
const TenantTicketsPage = lazy(() =>
  import("@/pages/tenant/TenantTicketsPage").then((m) => ({ default: m.TenantTicketsPage })),
);
const TenantContractPage = lazy(() =>
  import("@/pages/tenant/TenantContractPage").then((m) => ({ default: m.TenantContractPage })),
);
const TenantNotificationsPage = lazy(() =>
  import("@/pages/tenant/TenantNotificationsPage").then((m) => ({
    default: m.TenantNotificationsPage,
  })),
);

function SmartHomeRedirect() {
  const { user, isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return null;
  }
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getDefaultHomeRoute(user.role)} replace />;
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense
            fallback={
              <div className="mx-auto max-w-7xl p-6">
                <PageSkeleton />
              </div>
            }
          >
            <Routes>
              {/* Public / Guest Auth */}
              <Route element={<GuestOnlyRoute />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
              </Route>

              {/* System Diagnostics */}
              <Route element={<SystemShellLayout />}>
                <Route path="/health" element={<SystemHealthPage />} />
                <Route path="/admin/health" element={<SystemHealthPage />} />
              </Route>

              {/* Admin & Staff Workspace (LANDLORD | STAFF) */}
              <Route element={<ProtectedRoute allowedRoles={["LANDLORD", "STAFF"]} />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="properties" element={<PropertiesRoomsPage />} />
                  <Route path="tenants" element={<TenantsPage />} />
                  <Route path="contracts" element={<ContractsPage />} />
                  <Route path="assets" element={<AssetsPage />} />
                  <Route path="utilities" element={<UtilitiesPage />} />
                  <Route path="invoices" element={<InvoicesPage />} />
                  <Route path="expenses" element={<ExpensesPage />} />
                  <Route path="tickets" element={<AdminTicketsPage />} />

                  {/* Legacy aliases from Dashboard links */}
                  <Route path="billing" element={<Navigate to="/admin/invoices" replace />} />
                  <Route path="finance" element={<Navigate to="/admin/expenses" replace />} />

                  {/* Landlord-only Staff & Audit Log routes */}
                  <Route element={<ProtectedRoute allowedRoles={["LANDLORD"]} />}>
                    <Route path="staff" element={<StaffPage />} />
                    <Route path="audit-logs" element={<AuditLogPage />} />
                  </Route>
                </Route>
              </Route>

              {/* Tenant Self-Service Portal (TENANT only) */}
              <Route element={<ProtectedRoute allowedRoles={["TENANT"]} />}>
                <Route path="/tenant" element={<TenantLayout />}>
                  <Route index element={<Navigate to="/tenant/overview" replace />} />
                  <Route path="overview" element={<TenantHomePage />} />
                  <Route path="invoices" element={<TenantInvoicesPage />} />
                  <Route path="tickets" element={<TenantTicketsPage />} />
                  <Route path="contracts" element={<TenantContractPage />} />
                  <Route path="notifications" element={<TenantNotificationsPage />} />
                </Route>
              </Route>

              <Route path="/" element={<SmartHomeRedirect />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
