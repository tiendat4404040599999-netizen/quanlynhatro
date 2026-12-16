import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  Home,
  Package,
  Phone,
  Receipt,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { Link } from "react-router-dom";

import { CurrencyDisplay, PageSkeleton, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { tenantPortalService } from "@/services/tenantPortalService";
import type { TenantOverview } from "@/types/domain";
import { formatDateVN } from "@/utils/formatters";

export function TenantHomePage() {
  const [overview, setOverview] = useState<TenantOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await tenantPortalService.getOverview();
      setOverview(data);
    } catch (err: unknown) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (isLoading && !overview) {
    return <PageSkeleton />;
  }

  const remainingDebt = overview ? Number(overview.unpaid_invoices.total_remaining_amount) : 0;
  const hasDueInvoices =
    overview !== null &&
    (overview.unpaid_invoices.unpaid_count > 0 ||
      overview.unpaid_invoices.overdue_count > 0 ||
      remainingDebt > 0);
  const hasOnlyPendingConfirm =
    overview !== null && !hasDueInvoices && overview.unpaid_invoices.pending_confirm_count > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Xin chào, {overview?.full_name ?? "Khách thuê"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi thông tin phòng đang thuê, thanh toán hóa đơn VietQR và gửi yêu cầu hỗ trợ.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadOverview()}
          disabled={isLoading}
        >
          <RefreshCw
            className={isLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
            aria-hidden="true"
          />
          <span>Cập nhật</span>
        </Button>
      </div>

      {errorMsg ? (
        <div
          aria-live="polite"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {overview ? (
        <>
          {/* Unpaid / Overdue Payment Banner */}
          {hasDueInvoices ? (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-amber-50/80 to-rose-50/70 p-4 shadow-xs sm:flex-row sm:items-center sm:px-6 sm:py-5">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 sm:text-base">
                    Bạn đang có{" "}
                    {overview.unpaid_invoices.overdue_count > 0
                      ? `${overview.unpaid_invoices.overdue_count} hóa đơn quá hạn`
                      : `${overview.unpaid_invoices.unpaid_count} hóa đơn chưa thanh toán`}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-700 sm:text-sm">
                    Tổng số tiền cần thanh toán:{" "}
                    <span className="font-bold text-rose-700">
                      <CurrencyDisplay amount={remainingDebt} />
                    </span>
                    {overview.unpaid_invoices.pending_confirm_count > 0
                      ? ` (${overview.unpaid_invoices.pending_confirm_count} hóa đơn khác đang chờ xác nhận)`
                      : ""}
                  </p>
                </div>
              </div>

              <Button asChild className="shrink-0 bg-indigo-600 text-white hover:bg-indigo-700">
                <Link to="/tenant/invoices">
                  <span>Thanh toán ngay</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : hasOnlyPendingConfirm ? (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
                <p className="text-sm font-medium text-indigo-950">
                  Biên lai thanh toán của bạn đã được gửi và đang chờ chủ trọ xác nhận.
                </p>
              </div>
              <Button variant="outline" size="sm" asChild className="shrink-0 bg-white">
                <Link to="/tenant/invoices">Kiểm tra hóa đơn</Link>
              </Button>
            </div>
          ) : null}

          <section className="grid gap-4 md:grid-cols-3">
            {/* Room Info Card */}
            <Card className="shadow-xs md:col-span-2">
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Home className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    <CardTitle>
                      {overview.current_room
                        ? `Phòng ${overview.current_room.room_number} — Tầng ${overview.current_room.floor}`
                        : "Chưa gắn hợp đồng phòng"}
                    </CardTitle>
                  </div>
                  <CardDescription>
                    {overview.property
                      ? `${overview.property.name}${
                          overview.current_room
                            ? ` • Diện tích ${overview.current_room.area_sqm} m² • Mã HĐ: ${overview.current_room.contract_code}`
                            : ""
                        }`
                      : "Đang cập nhật thông tin khu trọ"}
                  </CardDescription>
                </div>

                {overview.current_room ? (
                  <StatusBadge status={overview.current_room.contract_status} />
                ) : null}
              </CardHeader>

              <CardContent>
                {overview.current_room ? (
                  <dl className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border bg-slate-50/70 p-3">
                      <dt className="text-xs text-muted-foreground">Giá thuê hàng tháng</dt>
                      <dd className="mt-1 text-base font-bold text-foreground">
                        <CurrencyDisplay amount={overview.current_room.monthly_rent} />
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border bg-slate-50/70 p-3">
                      <dt className="text-xs text-muted-foreground">Tiền đặt cọc</dt>
                      <dd className="mt-1 text-base font-semibold text-foreground">
                        <CurrencyDisplay amount={overview.current_room.deposit_amount} />
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border bg-slate-50/70 p-3">
                      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        <span>Hết hạn hợp đồng</span>
                      </dt>
                      <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                        {formatDateVN(overview.current_room.end_date)}
                      </dd>
                      <dd className="mt-0.5 text-[11px] text-muted-foreground">
                        Còn {Math.max(0, overview.current_room.days_until_expiry)} ngày
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Tài khoản của bạn hiện chưa có hợp đồng thuê phòng hiệu lực.
                  </p>
                )}

                {overview.property ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                    <div className="flex items-start gap-2">
                      <Building2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                      <span>{overview.property.address}</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span>
                        Điện:{" "}
                        <strong className="text-foreground">
                          <CurrencyDisplay amount={overview.property.default_electricity_price} />
                        </strong>
                        /kWh
                      </span>
                      <span>
                        Nước:{" "}
                        <strong className="text-foreground">
                          <CurrencyDisplay amount={overview.property.default_water_price} />
                        </strong>
                        /m³
                      </span>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {/* Unpaid Invoice Summary Card */}
            <Card className="shadow-xs">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Công nợ hóa đơn</CardTitle>
                  <Receipt className="h-4 w-4 text-amber-600" aria-hidden="true" />
                </div>
                <CardDescription>Tổng số tiền cần thanh toán</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <p
                  className={
                    remainingDebt > 0
                      ? "text-2xl font-bold text-rose-700"
                      : "text-2xl font-bold text-emerald-700"
                  }
                >
                  <CurrencyDisplay amount={overview.unpaid_invoices.total_remaining_amount} />
                </p>

                <div className="flex flex-wrap gap-1.5 text-xs">
                  <StatusBadge
                    status={overview.unpaid_invoices.unpaid_count > 0 ? "UNPAID" : "PAID"}
                    label={
                      overview.unpaid_invoices.unpaid_count > 0
                        ? `${overview.unpaid_invoices.unpaid_count} chưa trả`
                        : "Không có nợ"
                    }
                  />
                  {overview.unpaid_invoices.pending_confirm_count > 0 ? (
                    <StatusBadge
                      status="PENDING_CONFIRM"
                      label={`${overview.unpaid_invoices.pending_confirm_count} chờ duyệt`}
                    />
                  ) : null}
                  {overview.unpaid_invoices.overdue_count > 0 ? (
                    <StatusBadge
                      status="OVERDUE"
                      label={`${overview.unpaid_invoices.overdue_count} quá hạn`}
                    />
                  ) : null}
                </div>

                <Button className="w-full" size="sm" asChild>
                  <Link to="/tenant/invoices">Xem hóa đơn & Đóng tiền</Link>
                </Button>
              </CardContent>
            </Card>
          </section>

          {/* Quick Shortcuts Grid (4 actions) */}
          <section aria-label="Lối tắt chức năng">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Lối tắt nhanh
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Link
                to="/tenant/invoices"
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition-all hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-colors group-hover:bg-emerald-100">
                  <CreditCard className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Đóng tiền phòng</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Mã VietQR & gửi biên lai
                  </p>
                </div>
              </Link>

              <Link
                to="/tenant/tickets"
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition-all hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 transition-colors group-hover:bg-amber-100">
                  <Wrench className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Báo hỏng / Hỗ trợ</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {overview.open_tickets_count} yêu cầu đang mở
                  </p>
                </div>
              </Link>

              <Link
                to="/tenant/contracts"
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition-all hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition-colors group-hover:bg-indigo-100">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Xem hợp đồng</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Điều khoản & bản in PDF
                  </p>
                </div>
              </Link>

              <Link
                to="/tenant/contracts#assets"
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition-all hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition-colors group-hover:bg-slate-200">
                  <Package className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Tài sản trong phòng</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Danh mục bàn giao phòng
                  </p>
                </div>
              </Link>
            </div>
          </section>

          {/* Contacts & Residency Status */}
          <section className="grid gap-4 md:grid-cols-2">
            <Card className="shadow-xs md:col-span-2">
              <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <CardTitle>Hotline Ban quản lý khu trọ</CardTitle>
                  <CardDescription>
                    Liên hệ trực tiếp chủ trọ hoặc nhân viên phụ trách khi cần hỗ trợ khẩn cấp
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Tạm trú:</span>
                  <StatusBadge status={overview.temporary_residence_status} />
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {overview.landlord_contact ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {overview.landlord_contact.full_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {overview.landlord_contact.position ?? "Chủ trọ"} —{" "}
                        {overview.landlord_contact.email}
                      </p>
                    </div>
                    {overview.landlord_contact.phone ? (
                      <a
                        href={`tel:${overview.landlord_contact.phone}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{overview.landlord_contact.phone}</span>
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {overview.staff_contacts.map((staff) => (
                  <div
                    key={staff.email}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {staff.full_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {staff.position ?? "Nhân viên quản lý"} — {staff.email}
                      </p>
                    </div>
                    {staff.phone ? (
                      <a
                        href={`tel:${staff.phone}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{staff.phone}</span>
                      </a>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          </section>
        </>
      ) : null}
    </div>
  );
}
