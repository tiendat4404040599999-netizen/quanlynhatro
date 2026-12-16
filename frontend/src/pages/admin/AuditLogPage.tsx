import { useCallback, useEffect, useState } from "react";
import { Clock, History, List, RefreshCw } from "lucide-react";

import {
  DataTable,
  type DataTableColumn,
  PageSkeleton,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { staffService } from "@/services/staffService";
import type { AuditLogItem, StaffItem } from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateTimeVN } from "@/utils/formatters";

export function AuditLogPage() {
  const toast = useToast();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [staffOptions, setStaffOptions] = useState<StaffItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"timeline" | "table">("timeline");

  const [filterUserId, setFilterUserId] = useState<string>("ALL");
  const [filterAction, setFilterAction] = useState<string>("");
  const [filterEntityType, setFilterEntityType] = useState<string>("ALL");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");

  useEffect(() => {
    void staffService
      .listStaff({ page: 1, page_size: 100 })
      .then((res) => setStaffOptions(res.items))
      .catch(() => setStaffOptions([]));
  }, []);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await staffService.listAuditLogs({
        user_id: filterUserId !== "ALL" ? Number(filterUserId) : undefined,
        action: filterAction.trim() || undefined,
        entity_type: filterEntityType !== "ALL" ? filterEntityType : undefined,
        from_date: fromDate ? `${fromDate}T00:00:00` : undefined,
        to_date: toDate ? `${toDate}T23:59:59` : undefined,
        page,
        page_size: pageSize,
      });
      setLogs(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải nhật ký thao tác", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [filterUserId, filterAction, filterEntityType, fromDate, toDate, page, toast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const columns: DataTableColumn<AuditLogItem>[] = [
    {
      key: "time",
      header: "Thời gian",
      render: (log) => (
        <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">
          {formatDateTimeVN(log.created_at)}
        </span>
      ),
    },
    {
      key: "actor",
      header: "Người thực hiện",
      render: (log) => (
        <div className="flex items-center gap-2">
          <div>
            <p className="font-medium text-foreground">{log.actor_name ?? "Hệ thống"}</p>
            <p className="text-xs text-muted-foreground">{log.actor_email ?? "—"}</p>
          </div>
          {log.actor_role ? <StatusBadge status={log.actor_role} showDot={false} /> : null}
        </div>
      ),
    },
    {
      key: "action",
      header: "Hành động",
      render: (log) => (
        <code className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
          {log.action}
        </code>
      ),
    },
    {
      key: "entity",
      header: "Đối tượng",
      render: (log) => (
        <span className="font-mono text-xs text-slate-700">
          {log.entity_type} #{log.entity_id}
        </span>
      ),
    },
    {
      key: "details",
      header: "Chi tiết",
      render: (log) => (
        <p className="max-w-md truncate font-mono text-xs text-muted-foreground">
          {JSON.stringify(log.details_json)}
        </p>
      ),
    },
    {
      key: "ip",
      header: "IP",
      render: (log) => (
        <span className="font-mono text-xs text-slate-500">{log.ip_address ?? "—"}</span>
      ),
    },
  ];

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Nhật ký thao tác hệ thống</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Giám sát toàn bộ thao tác tạo, sửa, xóa, điều chuyển tài sản và xác nhận thanh toán.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                viewMode === "timeline"
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:text-foreground",
              )}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dòng thời gian</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                viewMode === "table"
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:text-foreground",
              )}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bảng</span>
            </button>
          </div>

          <Button variant="outline" size="sm" onClick={() => void loadLogs()} disabled={isLoading}>
            <RefreshCw
              className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </Button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">Nhân viên</label>
          <select
            value={filterUserId}
            onChange={(e) => {
              setFilterUserId(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
          >
            <option value="ALL">Tất cả người thao tác</option>
            {staffOptions.map((st) => (
              <option key={st.id} value={String(st.id)}>
                {st.full_name} ({st.email})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">Mã hành động</label>
          <input
            value={filterAction}
            onChange={(e) => {
              setFilterAction(e.target.value);
              setPage(1);
            }}
            placeholder="TRANSFER_ASSET, LOGIN..."
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">Loại thực thể</label>
          <select
            value={filterEntityType}
            onChange={(e) => {
              setFilterEntityType(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
          >
            <option value="ALL">Tất cả</option>
            <option value="properties">Khu trọ (properties)</option>
            <option value="rooms">Phòng (rooms)</option>
            <option value="assets">Tài sản (assets)</option>
            <option value="contracts">Hợp đồng (contracts)</option>
            <option value="invoices">Hóa đơn (invoices)</option>
            <option value="support_tickets">Ticket (support_tickets)</option>
            <option value="users">Người dùng (users)</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">Từ ngày</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">Đến ngày</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs"
          />
        </div>
      </div>

      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={logs}
          rowKey={(l) => l.id}
          isLoading={isLoading}
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          totalPages={totalPages}
          onPageChange={setPage}
          emptyTitle="Chưa có nhật ký nào"
          emptyDescription="Không tìm thấy bản ghi nhật ký phù hợp với bộ lọc hiện tại."
        />
      ) : isLoading ? (
        <PageSkeleton />
      ) : logs.length === 0 ? (
        <Card className="shadow-xs">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <History className="h-8 w-8 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">Chưa có nhật ký thao tác</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Thử nới rộng khoảng thời gian hoặc đặt lại bộ lọc.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="shadow-xs">
            <CardContent className="divide-y divide-border p-0">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-4 px-5 py-4">
                  <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                    <History className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {log.actor_name ?? "Hệ thống"}
                        </span>
                        {log.actor_role ? <StatusBadge status={log.actor_role} showDot={false} /> : null}
                        <code className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                          {log.action}
                        </code>
                        <span className="font-mono text-xs text-slate-600">
                          {log.entity_type} #{log.entity_id}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatDateTimeVN(log.created_at)}
                      </span>
                    </div>

                    <pre className="overflow-x-auto rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
                      {JSON.stringify(log.details_json, null, 2)}
                    </pre>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Tổng {totalItems} bản ghi nhật ký</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Trước
              </Button>
              <span className="font-medium text-foreground">
                Trang {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Sau
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
