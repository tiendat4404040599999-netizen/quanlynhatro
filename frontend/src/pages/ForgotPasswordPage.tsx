import { useState } from "react";
import { ArrowLeft, Building2, CheckCircle2, Mail } from "lucide-react";
import { Link } from "react-router-dom";

import { useToast } from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { authService } from "@/services/authService";

export function ForgotPasswordPage() {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setSubmitting(true);
    try {
      await authService.forgotPassword(email.trim());
      setSubmitted(true);
      toast.success("Đã tiếp nhận yêu cầu khôi phục mật khẩu");
    } catch (err: unknown) {
      toast.error("Không thể gửi yêu cầu", extractApiErrorMessage(err));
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
            <p className="text-xs text-muted-foreground">Khôi phục quyền truy cập tài khoản</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
          {submitted ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-bold text-foreground">Kiểm tra hộp thư của bạn</h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Nếu email <strong className="text-foreground">{email}</strong> đã được đăng ký,
                liên kết đặt lại mật khẩu (hiệu lực 15 phút) đã được gửi tới địa chỉ này.
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <Button asChild className="w-full">
                  <Link to="/reset-password">Tôi đã có mã xác thực / Đặt lại mật khẩu</Link>
                </Button>
                <Button variant="outline" asChild className="w-full">
                  <Link to="/login">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Quay lại đăng nhập</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold tracking-tight text-foreground">Quên mật khẩu</h1>
                <p className="text-sm text-muted-foreground">
                  Nhập email tài khoản SmartRent của bạn để nhận hướng dẫn đặt lại mật khẩu mới.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="forgot-email" className="block text-sm font-medium text-foreground">
                  Email đăng nhập
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ten@smartrent.vn"
                    className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                  />
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? "Đang gửi yêu cầu..." : "Gửi hướng dẫn đặt lại mật khẩu"}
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
          )}
        </div>
      </div>
    </div>
  );
}
