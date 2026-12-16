import { Activity, Building2, ExternalLink, Home } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";

import { BACKEND_DOCS_URL } from "@/services/apiClient";
import { useAppStore } from "@/stores/appStore";
import { cn } from "@/utils/cn";

export function SystemShellLayout() {
  const { activeRole, setActiveRole } = useAppStore();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight text-foreground">SmartRent</p>
              <p className="text-xs text-muted-foreground">
                Hệ thống Quản lý Nhà trọ Chuyên nghiệp
              </p>
            </div>
          </div>

          <nav aria-label="Điều hướng chính" className="flex flex-wrap items-center gap-1.5">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )
              }
            >
              <Activity className="h-4 w-4" aria-hidden="true" />
              <span>Trạng thái hệ thống</span>
            </NavLink>

            <NavLink
              to="/tenant"
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )
              }
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Cổng khách thuê</span>
            </NavLink>

            <a
              href={BACKEND_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <span>Swagger API Docs</span>
              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <label htmlFor="role-preview-select" className="text-xs font-medium text-muted-foreground">
              Vai trò xem trước
            </label>
            <select
              id="role-preview-select"
              value={activeRole}
              onChange={(e) => setActiveRole(e.target.value as "LANDLORD" | "STAFF" | "TENANT")}
              className="h-8 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="LANDLORD">LANDLORD (Chủ trọ)</option>
              <option value="STAFF">STAFF (Nhân viên)</option>
              <option value="TENANT">TENANT (Khách thuê)</option>
            </select>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6">
          <span>SmartRent Monorepo Foundation — FastAPI + SQLAlchemy 2.0 + React 18</span>
          <span className="font-mono">API v1 (/api/v1/health)</span>
        </div>
      </footer>
    </div>
  );
}
