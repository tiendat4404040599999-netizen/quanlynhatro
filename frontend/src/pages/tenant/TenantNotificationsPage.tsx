import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

import { PageSkeleton, StatusBadge, useToast } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { notificationService } from "@/services/notificationService";
import type { NotificationItem, NotificationType } from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateTimeVN } from "@/utils/formatters";

const TYPE_FILTERS: { value: NotificationType | "ALL"; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "INVOICE", label: "Hóa đơn" },
  { value: "PAYMENT", label: "Thanh toán" },
  { value: "TICKET", label: "Báo hỏng" },
  { value: "CONTRACT", label: "Hợp đồng" },
];

export function TenantNotificationsPage() {
  const toast = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [typeFilter, setTypeFilter] = useState<NotificationType | "ALL">("ALL");
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await notificationService.listNotifications({ page: 1, page_size: 40 });
      setItems(data.items);
      setUnreadCount(data.unread_count);
    } catch (err: unknown) {
      toast.error("Không thể tải thông báo", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    if (typeFilter === "ALL") return items;
    return items.filter((item) => item.type === typeFilter);
  }, [items, typeFilter]);

  const handleMarkRead = async (item: NotificationItem) => {
    if (item.is_read) {
      return;
    }
    try {
      await notificationService.markRead(item.id);
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err: unknown) {
      toast.error("Thao tác thất bại", extractApiErrorMessage(err));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      toast.success("Đã đánh dấu đọc toàn bộ thông báo");
    } catch (err: unknown) {
      toast.error("Thao tác thất bại", extractApiErrorMessage(err));
    }
  };

  if (isLoading) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Thông báo của bạn</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unreadCount > 0 ? `Bạn có ${unreadCount} thông báo chưa đọc.` : "Bạn đã đọc tất cả thông báo."}
          </p>
        </div>

        {unreadCount > 0 ? (
          <Button variant="outline" size="sm" onClick={() => void handleMarkAllRead()}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Đánh dấu tất cả đã đọc</span>
          </Button>
        ) : null}
      </div>

      {/* Type Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setTypeFilter(f.value)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              typeFilter === f.value
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-border bg-card text-slate-600 hover:bg-slate-50",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card className="shadow-xs">
        <CardContent className="divide-y divide-border p-0">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Bell className="h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-foreground">Chưa có thông báo</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Mọi cập nhật về hóa đơn, hợp đồng và yêu cầu sửa chữa sẽ hiển thị tại đây.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void handleMarkRead(item)}
                className={cn(
                  "flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50",
                  !item.is_read && "bg-indigo-50/40",
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-sm",
                        !item.is_read ? "font-semibold text-foreground" : "font-medium text-slate-700",
                      )}
                    >
                      {item.title}
                    </span>
                    <StatusBadge
                      status={item.is_read ? "CLOSED" : "OPEN"}
                      label={item.is_read ? "Đã đọc" : "Mới"}
                      showDot={false}
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{item.message}</p>
                  <p className="text-[11px] text-slate-400">{formatDateTimeVN(item.created_at)}</p>
                </div>
              </button>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
