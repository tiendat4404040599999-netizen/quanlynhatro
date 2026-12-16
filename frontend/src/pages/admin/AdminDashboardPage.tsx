import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  RefreshCw,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";

import {
  CurrencyDisplay,
  DataTable,
  type DataTableColumn,
  PageSkeleton,
  StatusBadge,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { dashboardService } from "@/services/dashboardService";
import { useAuth } from "@/stores/authStore";
import type { DashboardReport } from "@/types/domain";
import { formatDateTimeVN } from "@/utils/formatters";

interface AlertRow {
  id: string;
  category: "Hợp đồng" | "Hóa đơn" | "Ticket";
  code: string;
  location: string;
  detail: string;
  status: string;
  amount: number | string | null;
}

export function AdminDashboardPage() {
  const { selectedPropertyId, properties } = useAuth();
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  const activePropertyName = useMemo(() => {
    if (selectedPropertyId === null) {
      return "Toàn bộ khu trọ được phân quyền";
    }
    return properties.find((p) => p.id === selectedPropertyId)?.name ?? `Khu trọ #${selectedPropertyId}`;
  }, [properties, selectedPropertyId]);

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await dashboardService.getAdminDashboard(selectedPropertyId);
      setReport(data);
    } catch (err: unknown) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  const alertRows = useMemo<AlertRow[]>(() => {
    if (!report) {
      return [];
    }
    const rows: AlertRow[] = [];

    for (const c of report.alerts.expiring_contracts) {
      rows.push({
        id: `contract-${c.contract_id}`,
        category: "Hợp đồng",
        code: c.contract_code,
        location: `${c.property_name} — ${c.room_number}`,
        detail: `${c.tenant_name} (còn ${c.days_remaining} ngày)`,
        status: c.status,
        amount: null,
      });
    }

    for (const inv of report.alerts.overdue_invoices) {
      rows.push({
        id: `invoice-${inv.invoice_id}`,
        category: "Hóa đơn",
        code: inv.invoice_code,
        location: `${inv.property_name} — ${inv.room_number}`,
        detail: `${inv.tenant_name} (Kỳ ${inv.month})`,
        status: inv.status,
        amount: inv.remaining_amount,
      });
    }

    for (const tk of report.alerts.urgent_tickets) {
      rows.push({
        id: `ticket-${tk.ticket_id}`,
        category: "Ticket",
        code: tk.ticket_code,
        location: `${tk.property_name} — ${tk.room_number}`,
        detail: `${tk.title} (${formatDateTimeVN(tk.created_at)})`,
        status: tk.priority,
        amount: null,
      });
    }

    return rows.filter((row) => {
      if (categoryFilter !== "ALL" && row.category !== categoryFilter) {
        return false;
      }
      if (searchTerm.trim()) {
        const kw = searchTerm.trim().toLowerCase();
        return (
          row.code.toLowerCase().includes(kw) ||
          row.location.toLowerCase().includes(kw) ||
          row.detail.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [report, categoryFilter, searchTerm]);

  const columns: DataTableColumn<AlertRow>[] = [
    {
      key: "category",
      header: "Phân loại",
      render: (row) => (
        <span className="font-medium text-slate-700">{row.category}</span>
      ),
    },
    {
      key: "code",
      header: "Mã tham chiếu",
      render: (row) => (
        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
          {row.code}
        </code>
      ),
    },
    {
      key: "location",
      header: "Khu trọ & Phòng",
      render: (row) => <span className="font-medium text-foreground">{row.location}</span>,
    },
    {
      key: "detail",
      header: "Chi tiết cần xử lý",
      render: (row) => <span className="text-muted-foreground">{row.detail}</span>,
    },
    {
      key: "amount",
      header: "Giá trị",
      align: "right",
      render: (row) =>
        row.amount !== null ? (
          <CurrencyDisplay amount={row.amount} className="text-rose-700" />
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  if (isLoading && !report) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Tổng quan vận hành</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Phạm vi hiển thị: <strong className="font-semibold text-foreground">{activePropertyName}</strong>
            {report ? ` — Kỳ báo cáo ${report.month}` : ""}
          </p>
        </div>

        <Button variant="outline" onClick={() => void fetchDashboard()} disabled={isLoading}>
          <RefreshCw
            className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
            aria-hidden="true"
          />
          <span>Làm mới số liệu</span>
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

      {report ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
                <p className="mt-1 text-xs text-muted-foreground">
                  {report.occupancy.occupied_rooms} / {report.occupancy.total_rooms} phòng đang thuê (
                  {report.occupancy.available_rooms} trống)
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Doanh thu thực thu</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-emerald-700">
                  <CurrencyDisplay amount={report.financials.actual_revenue} />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tổng phát hành: <CurrencyDisplay amount={report.financials.total_billed} />
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Công nợ chưa thu</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-amber-700">
                  <CurrencyDisplay amount={report.financials.total_all_time_debt} />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Trong kỳ {report.month}: <CurrencyDisplay amount={report.financials.outstanding_debt} />
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>Lợi nhuận ròng</CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">
                  <CurrencyDisplay
                    amount={report.financials.net_profit}
                    colorBySign
                    showSign
                  />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Chi phí vận hành: <CurrencyDisplay amount={report.financials.total_expenses} />
                </p>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Cảnh báo vận hành cần ưu tiên
              </h2>
              <p className="text-xs text-muted-foreground">
                Tổng hợp hợp đồng sắp hết hạn dưới 30 ngày, hóa đơn quá hạn và ticket khẩn cấp.
              </p>
            </div>

            <DataTable
              columns={columns}
              data={alertRows}
              rowKey={(row) => row.id}
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Tìm theo mã, phòng, tên khách..."
              filters={
                <select
                  aria-label="Lọc loại cảnh báo"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="ALL">Tất cả phân loại</option>
                  <option value="Hợp đồng">Hợp đồng sắp hết hạn</option>
                  <option value="Hóa đơn">Hóa đơn quá hạn</option>
                  <option value="Ticket">Ticket khẩn cấp</option>
                </select>
              }
              emptyTitle="Không có cảnh báo nào"
              emptyDescription="Toàn bộ hợp đồng, hóa đơn và yêu cầu hỗ trợ trong phạm vi lọc đang ở trạng thái ổn định."
            />
          </section>
        </>
      ) : null}
    </div>
  );
}
