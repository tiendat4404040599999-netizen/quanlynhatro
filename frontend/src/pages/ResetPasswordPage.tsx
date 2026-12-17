import { useState } from "react";
import { ArrowLeft, Building2, Eye, EyeOff, KeyRound } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { useToast } from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { authService } from "@/services/authService";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [token, setToken] = useState(() => searchParams.get("token") ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (token.trim().length < 20) {
      toast.warning("Mã đặt lại mật khẩu không hợp lệ", "Vui lòng kiểm tra lại liên kết hoặc mã token.");
      return;
    }
    if (newPassword.length < 6) {
      toast.warning("Mật khẩu quá ngắn", "Mật khẩu mới phải có ít nhất 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.warning("Mật khẩu xác nhận không khớp", "Vui lòng nhập lại giống mật khẩu mới.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.resetPassword(token.trim(), newPassword);
      toast.success("Đặt lại mật khẩu thành công", "Bạn có thể đăng nhập bằng mật khẩu mới.");
      navigate("/login", { replace: true });
    } catch (err: unknown) {
      toast.error("Đặt lại mật khẩu thất bại", extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-bold text-foreground">SmartRent</p>
            <p className="text-xs text-muted-foreground">Đặt lại mật khẩu tài khoản</p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8"
        >
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Tạo mật khẩu mới</h1>
            <p className="text-sm text-muted-foreground">
              Nhập mã xác thực từ email khôi phục và thiết lập mật khẩu mới cho tài khoản của bạn.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reset-token" className="block text-xs font-semibold text-foreground">
              Mã xác thực (Token) <span className="text-rose-600">*</span>
            </label>
            <input
              id="reset-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Dán mã token từ liên kết đặt lại mật khẩu"
              className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs text-foreground"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reset-pw" className="block text-xs font-semibold text-foreground">
              Mật khẩu mới (tối thiểu 6 ký tự) <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <input
                id="reset-pw"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10 w-full rounded-lg border border-input bg-background px-3 pr-9 text-sm text-foreground"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label="Hiện/ẩn mật khẩu"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reset-confirm" className="block text-xs font-semibold text-foreground">
              Xác nhận mật khẩu mới <span className="text-rose-600">*</span>
            </label>
            <input
              id="reset-confirm"
              type="password"
              required
              minLength={6}
              maxLength={128}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
            />
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? "Đang cập nhật..." : "Xác nhận đổi mật khẩu"}</span>
          </Button>

          <div className="border-t border-border pt-4 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quay lại trang đăng nhập</span>
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
