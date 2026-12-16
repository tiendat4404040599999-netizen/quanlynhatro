import { cn } from "@/utils/cn";

type BadgeTone = "emerald" | "amber" | "rose" | "indigo" | "slate";

interface StatusConfig {
  label: string;
  tone: BadgeTone;
}

const STATUS_MAP: Record<string, StatusConfig> = {
  // Room statuses
  AVAILABLE: { label: "Còn trống", tone: "emerald" },
  OCCUPIED: { label: "Đang thuê", tone: "indigo" },
  RESERVED: { label: "Đã cọc", tone: "amber" },
  MAINTENANCE: { label: "Đang bảo trì", tone: "rose" },

  // Invoice statuses
  PAID: { label: "Đã thanh toán", tone: "emerald" },
  UNPAID: { label: "Chưa thanh toán", tone: "amber" },
  PENDING_CONFIRM: { label: "Chờ xác nhận", tone: "indigo" },
  PARTIAL: { label: "Thanh toán một phần", tone: "amber" },
  OVERDUE: { label: "Quá hạn", tone: "rose" },

  // Contract statuses
  ACTIVE: { label: "Đang hiệu lực", tone: "emerald" },
  EXPIRING_SOON: { label: "Sắp hết hạn", tone: "amber" },
  EXPIRED: { label: "Đã hết hạn", tone: "rose" },
  TERMINATED: { label: "Đã thanh lý", tone: "slate" },

  // Ticket statuses
  OPEN: { label: "Mới tiếp nhận", tone: "rose" },
  IN_PROGRESS: { label: "Đang xử lý", tone: "amber" },
  RESOLVED: { label: "Đã xử lý", tone: "emerald" },
  CLOSED: { label: "Đã đóng", tone: "slate" },

  // Ticket priorities
  LOW: { label: "Thấp", tone: "slate" },
  MEDIUM: { label: "Trung bình", tone: "indigo" },
  HIGH: { label: "Cao", tone: "amber" },
  URGENT: { label: "Khẩn cấp", tone: "rose" },

  // Asset conditions
  NEW: { label: "Mới", tone: "emerald" },
  GOOD: { label: "Tốt", tone: "indigo" },
  DAMAGED: { label: "Hư hỏng", tone: "rose" },
  REPAIRING: { label: "Đang sửa chữa", tone: "amber" },
  DISPOSED: { label: "Đã thanh lý", tone: "slate" },

  // Temporary residence
  REGISTERED: { label: "Đã đăng ký tạm trú", tone: "emerald" },
  PENDING: { label: "Chờ đăng ký", tone: "amber" },

  // Roles
  LANDLORD: { label: "Chủ trọ", tone: "indigo" },
  STAFF: { label: "Nhân viên", tone: "slate" },
  TENANT: { label: "Khách thuê", tone: "emerald" },
};

const TONE_CLASSES: Record<BadgeTone, { wrapper: string; dot: string }> = {
  emerald: {
    wrapper: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  amber: {
    wrapper: "border-amber-200 bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
  },
  rose: {
    wrapper: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
  indigo: {
    wrapper: "border-indigo-200 bg-indigo-50 text-indigo-700",
    dot: "bg-indigo-500",
  },
  slate: {
    wrapper: "border-slate-200 bg-slate-100 text-slate-700",
    dot: "bg-slate-400",
  },
};

interface StatusBadgeProps {
  status: string;
  label?: string;
  showDot?: boolean;
  className?: string;
}

export function StatusBadge({
  status,
  label,
  showDot = true,
  className,
}: StatusBadgeProps) {
  const normalized = status.toUpperCase();
  const config = STATUS_MAP[normalized] ?? { label: status, tone: "slate" as BadgeTone };
  const toneStyle = TONE_CLASSES[config.tone];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        toneStyle.wrapper,
        className,
      )}
    >
      {showDot ? (
        <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", toneStyle.dot)} aria-hidden="true" />
      ) : null}
      <span>{label ?? config.label}</span>
    </span>
  );
}
