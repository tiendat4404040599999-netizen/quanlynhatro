import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, UserCog } from "lucide-react";

import { Modal } from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { authService } from "@/services/authService";
import { useAuth } from "@/stores/authStore";
import { cn } from "@/utils/cn";

interface AccountSettingsModalProps {
  open: boolean;
  onClose: () => void;
  defaultTab?: "profile" | "password";
}

export function AccountSettingsModal({
  open,
  onClose,
  defaultTab = "password",
}: AccountSettingsModalProps) {
  const { user, refreshProfile } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState<"profile" | "password">(defaultTab);

  // Profile form
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab);
    setFullName(user?.full_name ?? "");
    setPhone(user?.phone ?? "");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, [open, defaultTab, user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.warning("Họ và tên không hợp lệ", "Vui lòng nhập ít nhất 2 ký tự.");
      return;
    }

    setSavingProfile(true);
    try {
      await authService.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim() || null,
      });
      await refreshProfile();
      toast.success("Cập nhật hồ sơ cá nhân thành công");
      onClose();
    } catch (err: unknown) {
      toast.error("Cập nhật thất bại", extractApiErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.warning("Mật khẩu mới quá ngắn", "Vui lòng nhập ít nhất 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.warning("Xác nhận mật khẩu chưa khớp", "Vui lòng nhập lại mật khẩu mới giống nhau.");
      return;
    }
    if (currentPassword === newPassword) {
      toast.warning("Mật khẩu mới bị trùng", "Mật khẩu mới phải khác mật khẩu hiện tại.");
      return;
    }

    setSavingPassword(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      toast.success("Đổi mật khẩu thành công", "Vui lòng sử dụng mật khẩu mới cho lần đăng nhập sau.");
      onClose();
    } catch (err: unknown) {
      toast.error("Đổi mật khẩu thất bại", extractApiErrorMessage(err));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Tài khoản cá nhân"
      description={user ? `${user.full_name} (${user.email})` : undefined}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab("password")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
              tab === "password"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Đổi mật khẩu</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("profile")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
              tab === "profile"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hồ sơ cá nhân</span>
          </button>
        </div>

        {tab === "password" ? (
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="cur-pw" className="text-xs font-semibold text-foreground">
                Mật khẩu hiện tại <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="cur-pw"
                  type={showCurrent ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((p) => !p)}
                  aria-label="Hiện/ẩn mật khẩu hiện tại"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showCurrent ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-pw" className="text-xs font-semibold text-foreground">
                Mật khẩu mới (tối thiểu 6 ký tự) <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="new-pw"
                  type={showNew ? "text" : "password"}
                  required
                  minLength={6}
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((p) => !p)}
                  aria-label="Hiện/ẩn mật khẩu mới"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showNew ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-pw" className="text-xs font-semibold text-foreground">
                Xác nhận mật khẩu mới <span className="text-rose-600">*</span>
              </label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={6}
                maxLength={128}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" onClick={onClose}>
                Hủy
              </Button>
              <Button type="submit" disabled={savingPassword}>
                {savingPassword ? "Đang lưu..." : "Cập nhật mật khẩu"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Email đăng nhập</label>
              <input
                type="email"
                value={user?.email ?? ""}
                disabled
                className="h-9 w-full rounded-lg border border-border bg-slate-100 px-3 text-sm text-muted-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="acc-name" className="text-xs font-semibold text-foreground">
                Họ và tên <span className="text-rose-600">*</span>
              </label>
              <input
                id="acc-name"
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="acc-phone" className="text-xs font-semibold text-foreground">
                Số điện thoại
              </label>
              <input
                id="acc-phone"
                type="text"
                maxLength={20}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" onClick={onClose}>
                Hủy
              </Button>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? "Đang lưu..." : "Lưu thông tin"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
