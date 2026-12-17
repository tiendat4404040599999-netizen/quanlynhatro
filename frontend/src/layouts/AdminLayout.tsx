import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Building2,
  ChevronDown,
  FileSignature,
  FileText,
  Gauge,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Shield,
  Users,
  Wrench,
  X,
} from "lucide-react";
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

interface MenuItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  landlordOnly?: boolean;
}

interface MenuGroup {
  groupLabel: string;
  items: MenuItem[];
}

const ADMIN_MENU_GROUPS: MenuGroup[] = [
  {
    groupLabel: "Bảng điều khiển",
    items: [{ label: "Tổng quan", to: "/admin/dashboard", icon: LayoutDashboard }],
  },
  {
    groupLabel: "Cơ sở & Lưu trú",
    items: [
      { label: "Nhà trọ & Phòng", to: "/admin/properties", icon: Building2 },
      { label: "Khách thuê", to: "/admin/tenants", icon: Users },
      { label: "Hợp đồng", to: "/admin/contracts", icon: FileSignature },
      { label: "Tài sản", to: "/admin/assets", icon: Package },
    ],
  },
  {
    groupLabel: "Tài chính",
    items: [
      { label: "Chốt điện - nước", to: "/admin/utilities", icon: Gauge },
      { label: "Hóa đơn & Thu tiền", to: "/admin/invoices", icon: Receipt },
      { label: "Chi phí vận hành", to: "/admin/expenses", icon: BarChart3 },
    ],
  },
  {
    groupLabel: "Vận hành",
    items: [{ label: "Yêu cầu hỗ trợ", to: "/admin/tickets", icon: Wrench }],
  },
  {
    groupLabel: "Quản trị hệ thống",
    items: [
      { label: "Nhân viên", to: "/admin/staff", icon: Shield, landlordOnly: true },
      { label: "Nhật ký thao tác", to: "/admin/audit-logs", icon: History, landlordOnly: true },
    ],
  },
];

export function AdminLayout() {
  const { user, properties, selectedPropertyId, setSelectedPropertyId, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const isLandlord = user?.role === "LANDLORD";

  const visibleGroups = ADMIN_MENU_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.landlordOnly || isLandlord),
  })).filter((group) => group.items.length > 0);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);

  const handleConfirmLogout = () => {
    setLogoutConfirmOpen(false);
    logout();
    toast.info("Đã đăng xuất khỏi hệ thống");
    navigate("/login", { replace: true });
  };

  const renderSidebarNav = (isMobileDrawer: boolean) => (
    <nav aria-label="Menu quản trị" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {visibleGroups.map((group) => (
        <div key={group.groupLabel} className="space-y-1">
          {!collapsed || isMobileDrawer ? (
            <p className="px-3 pb-1 text-[11px] font-semibold text-slate-400">
              {group.groupLabel}
            </p>
          ) : null}

          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => {
                  if (isMobileDrawer) {
                    setMobileOpen(false);
                  }
                }}
                title={collapsed && !isMobileDrawer ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    collapsed && !isMobileDrawer && "justify-center px-2",
                    isActive
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!collapsed || isMobileDrawer ? (
                  <span className="truncate">{item.label}</span>
                ) : null}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "no-print hidden shrink-0 flex-col border-r border-border bg-card transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-64",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-border px-4",
            collapsed ? "justify-center" : "gap-2.5",
          )}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">SmartRent</p>
              <p className="truncate text-[11px] text-muted-foreground">Quản trị Nhà trọ</p>
            </div>
          ) : null}
        </div>

        {renderSidebarNav(false)}

        <div className="border-t border-border p-3">
          <NavLink
            to="/health"
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-slate-100 hover:text-foreground",
              collapsed && "justify-center px-2",
            )}
          >
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed ? <span>Trạng thái API</span> : null}
          </NavLink>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Điều hướng quản trị"
        >
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-card shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground">SmartRent</p>
                  <p className="text-[11px] text-muted-foreground">Quản trị Nhà trọ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderSidebarNav(true)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-border text-slate-600 hover:bg-slate-100 lg:flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* Property Switcher */}
            <div className="flex items-center gap-2">
              <Building2 className="hidden h-4 w-4 text-indigo-600 sm:block" aria-hidden="true" />
              <label htmlFor="property-switcher" className="sr-only">
                Chọn khu trọ làm việc
              </label>
              <select
                id="property-switcher"
                value={selectedPropertyId === null ? "ALL" : String(selectedPropertyId)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPropertyId(val === "ALL" ? null : Number(val));
                }}
                className="h-9 max-w-[200px] rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20 sm:max-w-xs sm:text-sm"
              >
                <option value="ALL">
                  {isLandlord ? "Tất cả khu trọ" : "Tất cả khu trọ phụ trách"}
                </option>
                {properties.map((prop) => (
                  <option key={prop.id} value={String(prop.id)}>
                    {prop.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <NotificationDropdown />

            {/* Account Menu */}
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-expanded={accountOpen}
                className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                  {user?.full_name?.charAt(0).toUpperCase() ?? "U"}
                </div>
                <div className="hidden max-w-[140px] sm:block">
                  <p className="truncate text-xs font-semibold text-foreground">{user?.full_name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {user?.role === "LANDLORD" ? "Chủ trọ" : "Nhân viên"}
                  </p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              </button>

              {accountOpen ? (
                <div className="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                  <div className="border-b border-border px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {user?.full_name}
                      </p>
                      {user?.role ? <StatusBadge status={user.role} showDot={false} /> : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{user?.email}</p>
                  </div>

                  <div className="space-y-1 p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setAccountModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      <KeyRound className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                      <span>Hồ sơ & Đổi mật khẩu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setLogoutConfirmOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      <AccountSettingsModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Xác nhận đăng xuất"
        description="Bạn có chắc chắn muốn kết thúc phiên làm việc hiện tại và quay lại màn hình đăng nhập?"
        confirmText="Đăng xuất"
        cancelText="Ở lại"
        variant="danger"
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
