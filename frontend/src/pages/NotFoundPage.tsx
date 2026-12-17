import { ArrowLeft, FileWarning, Home } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { getDefaultHomeRoute, useAuth } from "@/stores/authStore";

export function NotFoundPage() {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const homePath = isAuthenticated && user ? getDefaultHomeRoute(user.role) : "/login";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <FileWarning className="h-7 w-7" aria-hidden="true" />
        </div>

        <p className="mt-4 font-mono text-sm font-bold tracking-widest text-indigo-600">
          LỖI 404
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          Không tìm thấy trang yêu cầu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Đường dẫn{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            {location.pathname}
          </code>{" "}
          không tồn tại hoặc đã bị thay đổi.
        </p>

        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Button type="button" variant="outline" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Quay lại trang trước</span>
          </Button>
          <Button asChild>
            <Link to={homePath}>
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>{isAuthenticated ? "Về trang chủ của tôi" : "Về trang đăng nhập"}</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
