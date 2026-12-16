import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  FileWarning,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CurrencyDisplay, formatVnd, PageSkeleton, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { dashboardService } from "@/services/dashboardService";
import { invoiceService } from "@/services/invoiceService";
import { useAuth } from "@/stores/authStore";
import type { DashboardReport, InvoiceItem } from "@/types/domain";

function getCurrentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatShortMonth(monthStr: string): string {
  const [yr, mo] = monthStr.split("-");
  return `T${Number(mo)}/${yr.slice(2)}`;
}

function formatMillionAxis(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}tr`;
  }
  if (Math.abs(value) >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(value);
}

export function DashboardPage() {
  const { user, properties, selectedPropertyId, setSelectedPropertyId } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthStr());
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [pendingInvoices, setPendingInvoices] = useState<InvoiceItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [dashboardData, pendingRes] = await Promise.all([
        dashboardService.getAdminDashboard(selectedPropertyId, selectedMonth),
        invoiceService.listInvoices({
          property_id: selectedPropertyId ?? undefined,
          status: "PENDING_CONFIRM",
          page: 1,
          page_size: 5,
        }),
      ]);
      setReport(dashboardData);
      setPendingInvoices(pendingRes.items);
    } catch (err: unknown) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId, selectedMonth]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const revenueDeltaPct = useMemo<number | null>(() => {
    if (!report || report.chart_6_months.length < 2) {
      return null;
    }
    const curr = Number(report.chart_6_months[report.chart_6_months.length - 1].revenue);
    const prev = Number(report.chart_6_months[report.chart_6_months.length - 2].revenue);
    if (prev === 0) {
      return curr > 0 ? 100 : 0;
    }
    return Number((((curr - prev) / prev) * 100).toFixed(1));
  }, [report]);

  const barChartData = useMemo(() => {
    if (!report) {
      return [];
    }
    return report.chart_6_months.map((pt) => ({
      monthLabel: formatShortMonth(pt.month),
      revenue: Number(pt.revenue),
      expense: Number(pt.expense),
      profit: Number(pt.profit),
    }));
  }, [report]);

  const roomDonutData = useMemo(() => {
    if (!report) {
      return [];
    }
    return [
      { name: "Đang thuê", value: report.occupancy.occupied_rooms, color: "#4f46e5" },
      { name: "Còn trống", value: report.occupancy.available_rooms, color: "#10b981" },
      { name: "Đã cọc", value: report.occupancy.reserved_rooms, color: "#f59e0b" },
      { name: "Bảo trì", value: report.occupancy.maintenance_rooms, color: "#f43f5e" },
    ].filter((item) => item.value > 0);
  }, [report]);

  if (isLoading && !report) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Tổng quan vận hành</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi doanh thu, chi phí, công suất phòng và các đầu việc cần xử lý ngay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="dash-property-filter" className="text-xs font-medium text-muted-foreground">
              Khu trọ
            </label>
            <select
              id="dash-property-filter"
              value={selectedPropertyId === null ? "ALL" : String(selectedPropertyId)}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedPropertyId(val === "ALL" ? null : Number(val));
              }}
              className="h-9 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none"
            >
              <option value="ALL">
                {user?.role === "LANDLORD" ? "Tất cả khu trọ" : "Tất cả khu trọ phụ trách"}
              </option>
              {properties.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="dash-month-filter" className="text-xs font-medium text-muted-foreground">
              Tháng
            </label>
            <input
              id="dash-month-filter"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedMonth(e.target.value);
                }
              }}
              className="h-9 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <Button variant="outline" size="sm" onClick={() => void loadDashboard()} disabled={isLoading}>
            <RefreshCw
              className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </Button>
        </div>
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

      {report ? (
        <>
          {/* 4 Large KPI Cards */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Tổng doanh thu thực thu</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-foreground">
                  <CurrencyDisplay amount={report.financials.actual_revenue} />
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                  {revenueDeltaPct !== null ? (
                    <span
                      className={
                        revenueDeltaPct > 0
                          ? "inline-flex items-center gap-0.5 font-semibold text-emerald-700"
                          : revenueDeltaPct < 0
                            ? "inline-flex items-center gap-0.5 font-semibold text-rose-700"
                            : "font-medium text-slate-500"
                      }
                    >
                      {revenueDeltaPct > 0 ? (
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : revenueDeltaPct < 0 ? (
                        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : null}
                      {revenueDeltaPct > 0 ? `+${revenueDeltaPct}%` : `${revenueDeltaPct}%`}
                    </span>
                  ) : null}
                  <span className="text-muted-foreground">so với tháng trước</span>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Công nợ chưa thu</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-amber-700">
                  <CurrencyDisplay amount={report.financials.total_all_time_debt} />
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Riêng tháng {report.month}:{" "}
                  <CurrencyDisplay amount={report.financials.outstanding_debt} />
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Lợi nhuận ròng (Thu - Chi)</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">
                  <CurrencyDisplay amount={report.financials.net_profit} colorBySign showSign />
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Chi phí vận hành:{" "}
                  <CurrencyDisplay amount={report.financials.total_expenses} />
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Tỷ lệ lấp đầy phòng</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums text-foreground">
                  {report.occupancy.occupancy_rate}%
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${Math.min(100, report.occupancy.occupancy_rate)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {report.occupancy.occupied_rooms}/{report.occupancy.total_rooms} phòng đang thuê (
                  {report.occupancy.available_rooms} trống)
                </p>
              </CardContent>
            </Card>
          </section>

          {/* Charts Row */}
          <section className="grid gap-6 lg:grid-cols-12">
            <Card className="shadow-xs lg:col-span-8">
              <CardHeader>
                <CardTitle>Doanh thu — Chi phí — Lợi nhuận (6 tháng gần nhất)</CardTitle>
                <CardDescription>
                  So sánh hiệu quả tài chính theo từng tháng kết thúc tại kỳ {report.month}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={barChartData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="monthLabel"
                        tick={{ fontSize: 12, fill: "#64748b" }}
                        axisLine={{ stroke: "#e2e8f0" }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatMillionAxis}
                        tick={{ fontSize: 12, fill: "#64748b" }}
                        axisLine={false}
                        tickLine={false}
                        width={54}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [
                          formatVnd(Number(value)),
                          String(name),
                        ]}
                        contentStyle={{
                          borderRadius: "0.75rem",
                          borderColor: "#e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                      <Bar
                        dataKey="revenue"
                        name="Doanh thu"
                        fill="#4f46e5"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={28}
                      />
                      <Bar
                        dataKey="expense"
                        name="Chi phí"
                        fill="#f43f5e"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={28}
                      />
                      <Bar
                        dataKey="profit"
                        name="Lợi nhuận"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={28}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-xs lg:col-span-4">
              <CardHeader>
                <CardTitle>Cơ cấu trạng thái phòng</CardTitle>
                <CardDescription>
                  Tổng cộng {report.occupancy.total_rooms} phòng trong phạm vi chọn.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {roomDonutData.length === 0 ? (
                  <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
                    Chưa có dữ liệu phòng.
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={roomDonutData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={52}
                            outerRadius={78}
                            paddingAngle={3}
                          >
                            {roomDonutData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value: unknown, name: unknown) => [
                              `${value} phòng`,
                              String(name),
                            ]}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="grid w-full grid-cols-2 gap-2 pt-2">
                      {[
                        {
                          label: "Đang thuê",
                          count: report.occupancy.occupied_rooms,
                          dot: "bg-indigo-600",
                        },
                        {
                          label: "Còn trống",
                          count: report.occupancy.available_rooms,
                          dot: "bg-emerald-500",
                        },
                        {
                          label: "Đã cọc",
                          count: report.occupancy.reserved_rooms,
                          dot: "bg-amber-500",
                        },
                        {
                          label: "Bảo trì",
                          count: report.occupancy.maintenance_rooms,
                          dot: "bg-rose-500",
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs"
                        >
                          <span className="flex items-center gap-1.5 text-slate-600">
                            <span className={`h-2 w-2 rounded-full ${item.dot}`} aria-hidden="true" />
                            {item.label}
                          </span>
                          <span className="font-semibold tabular-nums text-foreground">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          {/* Cần xử lý ngay */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Cần xử lý ngay</h2>
              <p className="text-xs text-muted-foreground">
                Các khoản chờ duyệt chuyển khoản, hợp đồng sắp hết hạn và sự cố khẩn cấp.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {/* Pending Confirm Invoices */}
              <Card className="shadow-xs">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div className="flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    <CardTitle className="text-sm">Hóa đơn chờ duyệt ({pendingInvoices.length})</CardTitle>
                  </div>
                  <Link
                    to="/admin/billing"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    <span>Xử lý</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {pendingInvoices.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Không có hóa đơn nào đang chờ duyệt biên lai.
                    </p>
                  ) : (
                    pendingInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {inv.room_number} — {inv.tenant_name}
                          </p>
                          <p className="truncate font-mono text-[11px] text-muted-foreground">
                            {inv.invoice_code}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-semibold text-indigo-700">
                            <CurrencyDisplay amount={inv.remaining_amount} />
                          </p>
                          <StatusBadge status={inv.status} showDot={false} className="mt-1" />
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Expiring Contracts */}
              <Card className="shadow-xs">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    <CardTitle className="text-sm">
                      Hợp đồng sắp hết hạn ({report.alerts.expiring_contracts.length})
                    </CardTitle>
                  </div>
                  <Link
                    to="/admin/contracts"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    <span>Gia hạn</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {report.alerts.expiring_contracts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Không có hợp đồng nào sắp hết hạn trong 30 ngày tới.
                    </p>
                  ) : (
                    report.alerts.expiring_contracts.slice(0, 5).map((ct) => (
                      <div
                        key={ct.contract_id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {ct.room_number} ({ct.property_name})
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {ct.tenant_name} — {ct.contract_code}
                          </p>
                        </div>
                        <StatusBadge
                          status="EXPIRING_SOON"
                          label={`Còn ${ct.days_remaining} ngày`}
                          showDot={false}
                        />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Urgent Tickets + Overdue Invoices */}
              <Card className="shadow-xs">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div className="flex items-center gap-2">
                    <FileWarning className="h-4 w-4 text-rose-600" aria-hidden="true" />
                    <CardTitle className="text-sm">
                      Ticket khẩn cấp ({report.alerts.urgent_tickets.length})
                    </CardTitle>
                  </div>
                  <Link
                    to="/admin/tickets"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    <span>Xử lý</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {report.alerts.urgent_tickets.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Không có ticket khẩn cấp hoặc ưu tiên cao nào đang mở.
                    </p>
                  ) : (
                    report.alerts.urgent_tickets.slice(0, 5).map((tk) => (
                      <div
                        key={tk.ticket_id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            <Wrench className="mr-1 inline h-3 w-3 text-rose-600" aria-hidden="true" />
                            {tk.room_number} — {tk.title}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {tk.property_name} ({tk.ticket_code})
                          </p>
                        </div>
                        <StatusBadge status={tk.priority} showDot={false} />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
