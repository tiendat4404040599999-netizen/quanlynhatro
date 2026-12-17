import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  QrCode,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";

import { useToast } from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { getDefaultHomeRoute, useAuth } from "@/stores/authStore";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập địa chỉ email")
    .email("Địa chỉ email không đúng định dạng"),
  password: z
    .string()
    .min(6, "Mật khẩu phải có ít nhất 6 ký tự")
    .max(128, "Mật khẩu không được vượt quá 128 ký tự"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  {
    label: "Chủ trọ",
    roleHint: "Toàn quyền",
    email: "chutro@smartrent.vn",
    password: "123456",
    icon: ShieldCheck,
  },
  {
    label: "Nhân viên",
    roleHint: "Khu Cầu Giấy",
    email: "nhanvien1@smartrent.vn",
    password: "123456",
    icon: UserCheck,
  },
  {
    label: "Khách thuê",
    roleHint: "Phòng P101",
    email: "khachthue1@smartrent.vn",
    password: "123456",
    icon: Users,
  },
] as const;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const profile = await login(values.email, values.password);
      toast.success("Đăng nhập thành công", `Chào mừng ${profile.full_name} quay trở lại.`);
      navigate(getDefaultHomeRoute(profile.role), { replace: true });
    } catch (err: unknown) {
      setServerError(extractApiErrorMessage(err));
    }
  };

  const handleFillDemo = (account: (typeof DEMO_ACCOUNTS)[number]) => {
    setServerError(null);
    setValue("email", account.email, { shouldValidate: true, shouldDirty: true });
    setValue("password", account.password, { shouldValidate: true, shouldDirty: true });
    toast.info(`Đã điền tài khoản ${account.label}`, account.email);
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-12">
      {/* Left Brand Showcase */}
      <aside className="hidden flex-col justify-between bg-slate-900 px-10 py-10 text-slate-100 lg:col-span-5 lg:flex xl:px-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight text-white">SmartRent</p>
            <p className="text-xs text-slate-400">Nền tảng Quản lý Nhà trọ Chuyên nghiệp</p>
          </div>
        </div>

        <div className="my-auto space-y-8 py-12">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-white">
              Vận hành đa khu trọ minh bạch và chính xác trên một hệ thống duy nhất.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Từ quản lý phòng, bàn giao tài sản, hợp đồng điện tử đến chốt chỉ số điện nước, phát
              hành hóa đơn VietQR tự động và tiếp nhận báo hỏng từ khách thuê.
            </p>
          </div>

          <div className="space-y-4 border-t border-slate-800 pt-6">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-indigo-400">
                <QrCode className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Hóa đơn & Thanh toán VietQR</p>
                <p className="text-xs text-slate-400">
                  Sinh mã QR chính xác theo từng hóa đơn và đối soát biên lai chuyển khoản tức thì.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-emerald-400">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Phân quyền chặt chẽ 3 vai trò</p>
                <p className="text-xs text-slate-400">
                  Tách biệt Chủ trọ toàn quyền, Nhân viên theo khu trọ phụ trách và Cổng Khách thuê.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-amber-400">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Nhật ký thao tác bất biến</p>
                <p className="text-xs text-slate-400">
                  Lưu vết đầy đủ mọi giao dịch tài chính, thanh lý hợp đồng và điều chuyển tài sản.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 pt-5 text-xs text-slate-400">
          <span>SmartRent Property SaaS</span>
          <Link to="/health" className="text-slate-300 underline-offset-4 hover:underline">
            Kiểm tra trạng thái API
          </Link>
        </div>
      </aside>

      {/* Right Authentication Form */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-bold text-foreground">SmartRent</p>
              <p className="text-xs text-muted-foreground">Hệ thống Quản lý Nhà trọ</p>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">Đăng nhập hệ thống</h2>
              <p className="text-sm text-muted-foreground">
                Nhập tài khoản được cấp để truy cập không gian quản trị hoặc cổng khách thuê.
              </p>
            </div>

            <div aria-live="polite" className="mt-5">
              {serverError ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              ) : null}
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-sm font-medium text-foreground">
                  Email đăng nhập
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="ten@smartrent.vn"
                  {...register("email")}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                />
                {errors.email ? (
                  <p className="text-xs font-medium text-rose-600">{errors.email.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="password" className="block text-sm font-medium text-foreground">
                    Mật khẩu
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-indigo-600 underline-offset-4 hover:underline"
                  >
                    Quên mật khẩu?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu"
                    {...register("password")}
                    className="h-10 w-full rounded-lg border border-input bg-background pl-3.5 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiển thị mật khẩu"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password ? (
                  <p className="text-xs font-medium text-rose-600">{errors.password.message}</p>
                ) : null}
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>{isSubmitting ? "Đang đăng nhập..." : "Đăng nhập"}</span>
              </Button>
            </form>

            {/* Quick Demo Fill */}
            <div className="mt-6 border-t border-border pt-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">Đăng nhập nhanh (Demo)</p>
                <span className="font-mono text-[11px] text-muted-foreground">Mật khẩu: 123456</span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {DEMO_ACCOUNTS.map((account) => {
                  const Icon = account.icon;
                  return (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => handleFillDemo(account)}
                      className="flex flex-col items-start gap-1 rounded-lg border border-border bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Icon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                        <span>{account.label}</span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">{account.roleHint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
