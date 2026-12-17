import { useState } from "react";
import { Bell, Building2, FileText, Home, KeyRound, LogOut, Receipt, Wrench } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";

import {
  AccountSettingsModal,
  ConfirmDialog,
  NotificationDropdown,
  StatusBadge,
  useToast,
} from "@/components/common";
import { useAuth } from "@/stores/authStore";
import { cn } from "@/utils/cn";

const TENANT_NAV_ITEMS = [
  { label: "Trang chủ", fullLabel: "Trang chủ phòng trọ", to: "/tenant/overview", icon: Home },
  { label: "Hóa đơn", fullLabel: "Hóa đơn & Đóng tiền", to: "/tenant/invoices", icon: Receipt },
  { label: "Báo hỏng", fullLabel: "Báo hỏng & Hỗ trợ", to: "/tenant/tickets", icon: Wrench },
  { label: "Hợp đồng", fullLabel: "Hợp đồng & Tài sản", to: "/tenant/contracts", icon: FileText },
  { label: "Thông báo", fullLabel: "Thông báo", to: "/tenant/notifications", icon: Bell },
] as const;

export function TenantLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [unreadCount, setUnreadCount] = useState(0);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const handleConfirmLogout = () => {
    setLogoutConfirmOpen(false);
    logout();
    toast.info("Đã đăng xuất khỏi cổng khách thuê");
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Top Header (Desktop + Mobile Compact) */}
      <header className="no-print sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">SmartRent</p>
              <p className="text-[11px] text-muted-foreground">Cổng Khách thuê</p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav aria-label="Điều hướng cổng khách thuê" className="hidden items-center gap-1 md:flex">
            {TENANT_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isNotif = item.to === "/tenant/notifications";
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "relative inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                    )
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.fullLabel}</span>
                  {isNotif && unreadCount > 0 ? (
                    <span className="ml-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                      {unreadCount}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <NotificationDropdown onUnreadCountChange={setUnreadCount} />

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              title="Hồ sơ & Đổi mật khẩu"
              className="flex h-9 items-center gap-2 rounded-lg border border-border bg-slate-50/70 px-2.5 py-1 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50"
            >
              <KeyRound className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              <span className="hidden max-w-[130px] truncate text-xs font-semibold text-foreground sm:inline">
                {user?.full_name}
              </span>
              <span className="hidden sm:inline">
                <StatusBadge status="TENANT" showDot={false} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              aria-label="Đăng xuất"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content with bottom safe padding for mobile nav */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-8">
        <Outlet />
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Điều hướng nhanh di động"
        className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-card/95 backdrop-blur-xs md:hidden"
      >
        {TENANT_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isNotif = item.to === "/tenant/notifications";
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors",
                  isActive ? "text-indigo-600" : "text-slate-500 hover:text-slate-900",
                )
              }
            >
              <div className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {isNotif && unreadCount > 0 ? (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                ) : null}
              </div>
              <span className="truncate max-w-full">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <AccountSettingsModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Xác nhận đăng xuất"
        description="Bạn có muốn thoát khỏi Cổng Khách thuê SmartRent không?"
        confirmText="Đăng xuất"
        cancelText="Ở lại"
        variant="danger"
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
