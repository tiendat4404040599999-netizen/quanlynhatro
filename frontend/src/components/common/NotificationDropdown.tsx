import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

import { notificationService } from "@/services/notificationService";
import type { NotificationItem } from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateTimeVN } from "@/utils/formatters";

interface NotificationDropdownProps {
  onUnreadCountChange?: (count: number) => void;
}

export function NotificationDropdown({ onUnreadCountChange }: NotificationDropdownProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await notificationService.listNotifications({ page: 1, page_size: 8 });
      setItems(data.items);
      setUnreadCount(data.unread_count);
      onUnreadCountChange?.(data.unread_count);
    } catch {
      // Keep UI quiet on transient background poll failure
    } finally {
      setIsLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);

  const handleMarkRead = async (item: NotificationItem) => {
    if (item.is_read) {
      return;
    }
    try {
      await notificationService.markRead(item.id);
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      setUnreadCount((prev) => {
        const next = Math.max(0, prev - 1);
        onUnreadCountChange?.(next);
        return next;
      });
    } catch {
      // Ignore silent failure
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) {
      return;
    }
    try {
      await notificationService.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      onUnreadCountChange?.(0);
    } catch {
      // Ignore silent failure
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            void fetchNotifications();
          }
        }}
        aria-label="Thông báo"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-slate-600 transition-colors hover:bg-slate-100 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-card shadow-lg sm:w-96 z-40">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-foreground">Thông báo</p>
              <p className="text-xs text-muted-foreground">
                {unreadCount > 0 ? `${unreadCount} thông báo chưa đọc` : "Đã đọc toàn bộ"}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-indigo-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đọc tất cả</span>
              </button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {isLoading && items.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                Đang tải thông báo...
              </div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                Hiện chưa có thông báo mới nào.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleMarkRead(item)}
                  className={cn(
                    "w-full px-4 py-3 text-left transition-colors hover:bg-slate-50",
                    !item.is_read && "bg-indigo-50/40",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={cn(
                        "text-xs leading-snug",
                        !item.is_read ? "font-semibold text-foreground" : "font-medium text-slate-700",
                      )}
                    >
                      {item.title}
                    </p>
                    {!item.is_read ? (
                      <span
                        className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-600"
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.message}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    {formatDateTimeVN(item.created_at)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
