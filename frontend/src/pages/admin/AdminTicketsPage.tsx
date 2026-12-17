import { useCallback, useEffect, useMemo, useState } from "react";
import { Kanban, List, RefreshCw, Star, UserCheck, Wrench } from "lucide-react";

import {
  DataTable,
  type DataTableColumn,
  ImageLightboxModal,
  Modal,
  PageSkeleton,
  ProtectedImage,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { staffService } from "@/services/staffService";
import { ticketService } from "@/services/ticketService";
import { useAuth } from "@/stores/authStore";
import type {
  StaffItem,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketSummaryItem,
} from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateTimeVN } from "@/utils/formatters";

const KANBAN_COLUMNS: { status: TicketStatus; title: string; accent: string }[] = [
  { status: "OPEN", title: "Mới tiếp nhận", accent: "border-t-rose-500" },
  { status: "IN_PROGRESS", title: "Đang xử lý", accent: "border-t-amber-500" },
  { status: "RESOLVED", title: "Đã hoàn thành", accent: "border-t-emerald-500" },
  { status: "CLOSED", title: "Đã đóng", accent: "border-t-slate-400" },
];

const CATEGORY_LABELS: Record<TicketCategory, string> = {
  MAINTENANCE: "Sửa chữa / Báo hỏng",
  BILLING: "Hóa đơn / Thanh toán",
  SECURITY: "An ninh / Tiếng ồn",
  CONTRACT: "Hợp đồng / Tạm trú",
  OTHER: "Khác",
};

export function AdminTicketsPage() {
  const { user, selectedPropertyId } = useAuth();
  const toast = useToast();
  const isLandlord = user?.role === "LANDLORD";

  const [tickets, setTickets] = useState<TicketSummaryItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");

  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [staffOptions, setStaffOptions] = useState<StaffItem[]>([]);

  // Detail & Process Modal
  const [activeTicket, setActiveTicket] = useState<TicketSummaryItem | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [processForm, setProcessForm] = useState({
    assigned_to: "",
    status: "IN_PROGRESS" as TicketStatus,
    resolution_note: "",
    create_expense: false,
    expense_amount: 0,
    expense_description: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isLandlord) {
      return;
    }
    void staffService
      .listStaff({ is_active: true, page: 1, page_size: 100 })
      .then((res) => setStaffOptions(res.items))
      .catch(() => setStaffOptions([]));
  }, [isLandlord]);

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await ticketService.listTickets({
        property_id: selectedPropertyId ?? undefined,
        priority: priorityFilter !== "ALL" ? (priorityFilter as TicketPriority) : undefined,
        category: categoryFilter !== "ALL" ? (categoryFilter as TicketCategory) : undefined,
        search: search.trim() || undefined,
        page,
        page_size: pageSize,
      });
      setTickets(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách yêu cầu hỗ trợ", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId, priorityFilter, categoryFilter, search, page, toast]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const ticketsByStatus = useMemo(() => {
    const grouped: Record<TicketStatus, TicketSummaryItem[]> = {
      OPEN: [],
      IN_PROGRESS: [],
      RESOLVED: [],
      CLOSED: [],
    };
    for (const tk of tickets) {
      grouped[tk.status]?.push(tk);
    }
    return grouped;
  }, [tickets]);

  const openProcessModal = (ticket: TicketSummaryItem) => {
    setActiveTicket(ticket);
    setProcessForm({
      assigned_to: ticket.assigned_to ? String(ticket.assigned_to) : (user ? String(user.id) : ""),
      status: ticket.status,
      resolution_note: ticket.resolution_note ?? "",
      create_expense: false,
      expense_amount: 0,
      expense_description: "",
    });
  };

  const handleSaveTicketProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) {
      return;
    }
    setSaving(true);
    try {
      const result = await ticketService.updateTicket(activeTicket.id, {
        assigned_to: processForm.assigned_to ? Number(processForm.assigned_to) : null,
        status: processForm.status,
        resolution_note: processForm.resolution_note.trim() || null,
        create_expense: processForm.create_expense,
        expense_amount: processForm.create_expense ? Number(processForm.expense_amount) : null,
        expense_description:
          processForm.create_expense && processForm.expense_description.trim()
            ? processForm.expense_description.trim()
            : null,
      });

      toast.success(
        `Đã cập nhật ticket ${result.ticket_code}`,
        result.created_expense_id
          ? `Đã tự động ghi nhận khoản chi sửa chữa #${result.created_expense_id} vào sổ Chi phí.`
          : undefined,
      );
      setActiveTicket(null);
      await loadTickets();
    } catch (err: unknown) {
      toast.error("Cập nhật ticket thất bại", extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns: DataTableColumn<TicketSummaryItem>[] = [
    {
      key: "code",
      header: "Mã Ticket",
      render: (tk) => (
        <div>
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            {tk.ticket_code}
          </code>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{CATEGORY_LABELS[tk.category]}</p>
        </div>
      ),
    },
    {
      key: "room_tenant",
      header: "Phòng & Khách gửi",
      render: (tk) => (
        <div>
          <p className="font-semibold text-foreground">
            {tk.room_number} ({tk.property_name})
          </p>
          <p className="text-xs text-muted-foreground">{tk.tenant_name}</p>
        </div>
      ),
    },
    {
      key: "title",
      header: "Nội dung sự cố",
      render: (tk) => (
        <div>
          <p className="font-medium text-foreground">{tk.title}</p>
          <p className="line-clamp-1 max-w-xs text-xs text-muted-foreground">{tk.description}</p>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Ưu tiên",
      render: (tk) => <StatusBadge status={tk.priority} />,
    },
    {
      key: "assignee",
      header: "Người phụ trách",
      render: (tk) => (
        <span className="text-xs text-slate-700">{tk.assignee_name ?? "Chưa phân công"}</span>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (tk) => <StatusBadge status={tk.status} />,
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (tk) => (
        <Button variant="outline" size="sm" onClick={() => openProcessModal(tk)}>
          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Xử lý</span>
        </Button>
      ),
    },
  ];

  // Filter staff eligible for the active ticket's property
  const eligibleAssignees = useMemo(() => {
    if (!activeTicket) {
      return [];
    }
    const list: { id: number; label: string }[] = [];
    if (user) {
      list.push({ id: user.id, label: `${user.full_name} (Tôi)` });
    }
    for (const st of staffOptions) {
      if (st.id === user?.id) {
        continue;
      }
      if (st.assignments.some((a) => a.property_id === activeTicket.property_id)) {
        list.push({ id: st.id, label: `${st.full_name} (${st.email})` });
      }
    }
    return list;
  }, [activeTicket, staffOptions, user]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Trung tâm Xử lý Báo hỏng & Hỗ trợ
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi sự cố theo Bảng hoặc Kanban Board, phân công xử lý và ghi nhận chi phí sửa chữa.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                viewMode === "kanban"
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:text-foreground",
              )}
            >
              <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                viewMode === "list"
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:text-foreground",
              )}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bảng</span>
            </button>
          </div>

          <Button variant="outline" size="sm" onClick={() => void loadTickets()} disabled={isLoading}>
            <RefreshCw
              className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </Button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border bg-card p-3.5">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo mã ticket, tiêu đề, số phòng..."
          className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm sm:max-w-xs"
        />

        <select
          aria-label="Lọc mức độ ưu tiên"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="ALL">Tất cả mức độ</option>
          <option value="URGENT">Khẩn cấp</option>
          <option value="HIGH">Cao</option>
          <option value="MEDIUM">Trung bình</option>
          <option value="LOW">Thấp</option>
        </select>

        <select
          aria-label="Lọc danh mục"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="ALL">Tất cả danh mục</option>
          <option value="MAINTENANCE">Sửa chữa / Báo hỏng</option>
          <option value="BILLING">Hóa đơn</option>
          <option value="SECURITY">An ninh / Tiếng ồn</option>
          <option value="CONTRACT">Hợp đồng</option>
          <option value="OTHER">Khác</option>
        </select>
      </div>

      {viewMode === "list" ? (
        <DataTable
          columns={columns}
          data={tickets}
          rowKey={(tk) => tk.id}
          isLoading={isLoading}
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          totalPages={Math.ceil(totalItems / pageSize)}
          onPageChange={setPage}
          emptyTitle="Chưa có ticket nào"
          emptyDescription="Mọi yêu cầu báo hỏng hoặc hỗ trợ từ khách thuê sẽ hiển thị tại đây."
        />
      ) : isLoading ? (
        <PageSkeleton />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTickets = ticketsByStatus[col.status];
            return (
              <section
                key={col.status}
                className={cn(
                  "flex flex-col rounded-xl border border-border border-t-4 bg-slate-50/70 p-3",
                  col.accent,
                )}
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold text-foreground">{col.title}</h2>
                  <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700 border border-border">
                    {colTickets.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colTickets.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border bg-card/60 px-3 py-6 text-center text-xs text-muted-foreground">
                      Trống
                    </p>
                  ) : (
                    colTickets.map((tk) => (
                      <button
                        key={tk.id}
                        type="button"
                        onClick={() => openProcessModal(tk)}
                        className="w-full rounded-xl border border-border bg-card p-3.5 text-left shadow-2xs transition-all hover:border-indigo-300 hover:shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <code className="font-mono text-[11px] font-semibold text-indigo-700">
                            {tk.ticket_code}
                          </code>
                          <StatusBadge status={tk.priority} showDot={false} />
                        </div>

                        <p className="mt-2 line-clamp-2 text-sm font-semibold text-foreground">
                          {tk.title}
                        </p>

                        <p className="mt-1 text-xs text-muted-foreground">
                          Phòng {tk.room_number} · {tk.tenant_name}
                        </p>

                        <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-[11px] text-slate-500">
                          <span className="flex items-center gap-1 truncate">
                            <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {tk.assignee_name ?? "Chưa phân công"}
                            </span>
                          </span>

                          {tk.tenant_rating ? (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                              <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                              {tk.tenant_rating}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Ticket Detail & Processing Modal */}
      <Modal
        open={Boolean(activeTicket)}
        title={activeTicket ? `Xử lý Ticket ${activeTicket.ticket_code}` : ""}
        description={
          activeTicket
            ? `${activeTicket.property_name} — Phòng ${activeTicket.room_number} · Gửi lúc ${formatDateTimeVN(activeTicket.created_at)}`
            : undefined
        }
        size="lg"
        onClose={() => setActiveTicket(null)}
      >
        {activeTicket ? (
          <form onSubmit={handleSaveTicketProcess} className="space-y-5">
            <div className="space-y-2 rounded-xl border border-border bg-slate-50/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-foreground">{activeTicket.title}</p>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={activeTicket.priority} />
                  <StatusBadge status={activeTicket.status} />
                </div>
              </div>
              <p className="whitespace-pre-line text-slate-700">{activeTicket.description}</p>
              <p className="text-muted-foreground">
                Khách thuê: <strong>{activeTicket.tenant_name}</strong> (
                {activeTicket.tenant_phone ?? "—"})
              </p>

              {activeTicket.images_json.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 pt-2">
                  {activeTicket.images_json.map((imgUrl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightboxImageUrl(imgUrl)}
                      className="block overflow-hidden rounded-lg border border-border bg-white transition-opacity hover:opacity-90"
                      title="Bấm để phóng to"
                    >
                      <ProtectedImage
                        src={imgUrl}
                        alt={`Ảnh hiện trường ${idx + 1}`}
                        className="h-24 w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              ) : null}

              {activeTicket.tenant_rating ? (
                <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-amber-900">
                  <p className="font-semibold">
                    Đánh giá của khách thuê: {activeTicket.tenant_rating}/5 sao
                  </p>
                  {activeTicket.tenant_feedback ? (
                    <p className="mt-0.5 italic">"{activeTicket.tenant_feedback}"</p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Phân công nhân viên xử lý</label>
                <select
                  value={processForm.assigned_to}
                  onChange={(e) =>
                    setProcessForm((p) => ({ ...p, assigned_to: e.target.value }))
                  }
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="">Chưa phân công</option>
                  {eligibleAssignees.map((op) => (
                    <option key={op.id} value={String(op.id)}>
                      {op.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Trạng thái xử lý</label>
                <select
                  value={processForm.status}
                  onChange={(e) =>
                    setProcessForm((p) => ({ ...p, status: e.target.value as TicketStatus }))
                  }
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="OPEN" disabled={activeTicket.status !== "OPEN"}>
                    Mới tiếp nhận (OPEN)
                  </option>
                  <option value="IN_PROGRESS" disabled={activeTicket.status === "CLOSED"}>
                    Đang xử lý (IN_PROGRESS)
                  </option>
                  <option value="RESOLVED" disabled={activeTicket.status === "CLOSED"}>
                    Đã hoàn thành (RESOLVED)
                  </option>
                  <option value="CLOSED">Đã đóng (CLOSED)</option>
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium">Ghi chú kết quả xử lý</label>
                <textarea
                  rows={3}
                  value={processForm.resolution_note}
                  onChange={(e) =>
                    setProcessForm((p) => ({ ...p, resolution_note: e.target.value }))
                  }
                  placeholder="Mô tả phương án xử lý hoặc thời gian thợ đến kiểm tra..."
                  className="w-full rounded-lg border border-input bg-background p-3 text-sm"
                />
              </div>
            </div>

            {/* Quick Repair Expense Recording */}
            <div className="space-y-3 rounded-xl border border-border bg-slate-50/70 p-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={processForm.create_expense}
                  onChange={(e) =>
                    setProcessForm((p) => ({ ...p, create_expense: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span>Ghi nhận chi phí sửa chữa vào sổ Chi phí</span>
              </label>

              {processForm.create_expense ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Số tiền chi sửa chữa (VNĐ) *</label>
                    <input
                      type="number"
                      min={1000}
                      required
                      value={processForm.expense_amount}
                      onChange={(e) =>
                        setProcessForm((p) => ({ ...p, expense_amount: Number(e.target.value) }))
                      }
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Mô tả khoản chi (tùy chọn)</label>
                    <input
                      value={processForm.expense_description}
                      onChange={(e) =>
                        setProcessForm((p) => ({ ...p, expense_description: e.target.value }))
                      }
                      placeholder="Thay tụ kích điều hòa, vật tư..."
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button variant="outline" onClick={() => setActiveTicket(null)} disabled={saving}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Đang lưu..." : "Lưu cập nhật & Gửi thông báo"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <ImageLightboxModal
        open={lightboxImageUrl !== null}
        imageUrl={lightboxImageUrl}
        title="Ảnh hiện trường sự cố"
        onClose={() => setLightboxImageUrl(null)}
      />
    </div>
  );
}
