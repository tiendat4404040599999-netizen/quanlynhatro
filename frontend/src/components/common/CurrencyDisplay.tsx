import { cn } from "@/utils/cn";

interface CurrencyDisplayProps {
  amount: number | string | null | undefined;
  showSign?: boolean;
  colorBySign?: boolean;
  className?: string;
}

const vndFormatter = new Intl.NumberFormat("vi-VN");

export function formatVnd(amount: number | string | null | undefined): string {
  const num = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  if (!Number.isFinite(num)) {
    return "0 ₫";
  }
  const rounded = Math.round(num);
  return `${vndFormatter.format(rounded)} ₫`;
}

export function CurrencyDisplay({
  amount,
  showSign = false,
  colorBySign = false,
  className,
}: CurrencyDisplayProps) {
  const numeric = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  const safeValue = Number.isFinite(numeric) ? Math.round(numeric) : 0;

  const prefix = showSign && safeValue > 0 ? "+" : "";
  const formatted = `${prefix}${vndFormatter.format(safeValue)} ₫`;

  const colorClass = colorBySign
    ? safeValue > 0
      ? "text-emerald-700"
      : safeValue < 0
        ? "text-rose-700"
        : "text-slate-600"
    : "";

  return <span className={cn("tabular-nums font-medium", colorClass, className)}>{formatted}</span>;
}
