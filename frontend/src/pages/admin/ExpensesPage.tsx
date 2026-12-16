import { useCallback, useEffect, useMemo, useState } from "react";
import { Edit3, Plus, Trash2, Wallet } from "lucide-react";

import {
  ConfirmDialog,
  CurrencyDisplay,
  DataTable,
  type DataTableColumn,
  Modal,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { expenseService } from "@/services/expenseService";
import { roomService } from "@/services/roomService";
import { useAuth } from "@/stores/authStore";
import type { ExpenseCategory, ExpenseItem, RoomItem } from "@/types/domain";

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Sửa chữa",
  "Lương nhân viên",
  "Điện nước chung",
  "Mua tài sản",
  "Khác",
];

interface ExpenseFormState {
  property_id: number;
  room_id: string;
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  description: string;
}

export function ExpensesPage() {
  const { properties, selectedPropertyId } = useAuth();
  const toast = useToast();

  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);

  const [filterMonth, setFilterMonth] = useState<string>("");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");

  // Modal Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [formRooms, setFormRooms] = useState<RoomItem[]>([]);
  const [formState, setFormState] = useState<ExpenseFormState>(() => ({
    property_id: selectedPropertyId ?? properties[0]?.id ?? 0,
    room_id: "",
    category: "Sửa chữa",
    amount: 0,
    expense_date: new Date().toISOString().slice(0, 10),
    description: "",
  }));
  const [saving, setSaving] = useState(false);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<ExpenseItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadExpenses = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await expenseService.listExpenses({
        property_id: selectedPropertyId ?? undefined,
        month: filterMonth || undefined,
        category: filterCategory !== "ALL" ? (filterCategory as ExpenseCategory) : undefined,
        page,
        page_size: pageSize,
      });
      setExpenses(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách chi phí", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId, filterMonth, filterCategory, page, toast]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const categoryTotals = useMemo(() => {
    const totals: Record<ExpenseCategory, number> = {
      "Sửa chữa": 0,
      "Lương nhân viên": 0,
      "Điện nước chung": 0,
      "Mua tài sản": 0,
      Khác: 0,
    };
    let grandTotal = 0;
    for (const exp of expenses) {
      const amt = Number(exp.amount || 0);
      grandTotal += amt;
      totals[exp.category] = (totals[exp.category] ?? 0) + amt;
    }
    return { grandTotal, totals };
  }, [expenses]);

  const loadRoomsForProperty = async (propId: number) => {
    if (!propId) {
      setFormRooms([]);
      return;
    }
    try {
      const res = await roomService.listRooms({ property_id: propId, page: 1, page_size: 100 });
      setFormRooms(res.items);
    } catch {
      setFormRooms([]);
    }
  };

  const openCreateModal = () => {
    const pid = selectedPropertyId ?? properties[0]?.id ?? 0;
    setEditingExpense(null);
    setFormState({
      property_id: pid,
      room_id: "",
      category: "Sửa chữa",
      amount: 0,
      expense_date: new Date().toISOString().slice(0, 10),
      description: "",
    });
    void loadRoomsForProperty(pid);
    setModalOpen(true);
  };

  const openEditModal = (exp: ExpenseItem) => {
    setEditingExpense(exp);
    setFormState({
      property_id: exp.property_id,
      room_id: exp.room_id ? String(exp.room_id) : "",
      category: exp.category,
      amount: Number(exp.amount),
      expense_date: exp.expense_date,
      description: exp.description,
    });
    void loadRoomsForProperty(exp.property_id);
    setModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingExpense) {
        await expenseService.updateExpense(editingExpense.id, {
          room_id: formState.room_id ? Number(formState.room_id) : null,
          clear_room: !formState.room_id,
          category: formState.category,
          amount: Number(formState.amount),
          expense_date: formState.expense_date,
          description: formState.description.trim(),
        });
        toast.success("Đã cập nhật khoản chi phí");
      } else {
        await expenseService.createExpense({
          property_id: Number(formState.property_id),
          room_id: formState.room_id ? Number(formState.room_id) : null,
          category: formState.category,
          amount: Number(formState.amount),
          expense_date: formState.expense_date,
          description: formState.description.trim(),
        });
        toast.success("Đã ghi nhận khoản chi mới");
      }
      setModalOpen(false);
      await loadExpenses();
    } catch (err: unknown) {
      toast.error("Không thể lưu khoản chi", extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!deleteTarget) {
      return;
    }
    setDeleting(true);
    try {
      await expenseService.deleteExpense(deleteTarget.id);
      toast.success("Đã xóa khoản chi phí");
      setDeleteTarget(null);
      await loadExpenses();
    } catch (err: unknown) {
      toast.error("Không thể xóa khoản chi", extractApiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: DataTableColumn<ExpenseItem>[] = [
    {
      key: "date",
      header: "Ngày chi",
      render: (e) => <span className="font-mono text-xs text-muted-foreground">{e.expense_date}</span>,
    },
    {
      key: "category",
      header: "Danh mục",
      render: (e) => (
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {e.category}
        </span>
      ),
    },
    {
      key: "location",
      header: "Khu trọ / Phòng",
      render: (e) => (
        <div>
          <p className="font-medium text-foreground">{e.property_name}</p>
          <p className="text-xs text-muted-foreground">
            {e.room_number ? `Phòng ${e.room_number}` : "Chi phí chung tòa nhà"}
          </p>
        </div>
      ),
    },
    {
      key: "description",
      header: "Nội dung chi",
      render: (e) => <p className="max-w-md text-xs text-slate-700">{e.description}</p>,
    },
    {
      key: "amount",
      header: "Số tiền",
      align: "right",
      render: (e) => <CurrencyDisplay amount={e.amount} className="text-rose-700" />,
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openEditModal(e)}
            title="Sửa khoản chi"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-foreground"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(e)}
            title="Xóa khoản chi"
            className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Quản lý Chi phí vận hành</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi các khoản chi sửa chữa, lương nhân viên, điện nước chung và mua sắm tài sản.
          </p>
        </div>

        <Button onClick={openCreateModal} disabled={properties.length === 0}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Ghi nhận chi phí</span>
        </Button>
      </div>

      {/* Category Breakdown Cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Card className="border-indigo-200 bg-indigo-50/40 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
            <CardDescription className="text-indigo-800">Tổng chi (trang)</CardDescription>
            <Wallet className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-lg font-bold text-indigo-900">
              <CurrencyDisplay amount={categoryTotals.grandTotal} />
            </p>
          </CardContent>
        </Card>

        {EXPENSE_CATEGORIES.map((cat) => (
          <Card key={cat} className="shadow-xs">
            <CardHeader className="pb-1.5">
              <CardDescription>{cat}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-base font-bold text-foreground">
                <CurrencyDisplay amount={categoryTotals.totals[cat]} />
              </p>
            </CardContent>
          </Card>
        ))}
      </section>

      <DataTable
        columns={columns}
        data={expenses}
        rowKey={(e) => e.id}
        isLoading={isLoading}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Lọc theo tháng"
              type="month"
              value={filterMonth}
              onChange={(e) => {
                setFilterMonth(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            />
            {filterMonth ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilterMonth("");
                  setPage(1);
                }}
              >
                Tất cả tháng
              </Button>
            ) : null}

            <select
              aria-label="Lọc danh mục chi phí"
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">Tất cả danh mục</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        }
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        totalPages={Math.ceil(totalItems / pageSize)}
        onPageChange={setPage}
        emptyTitle="Chưa có khoản chi nào"
        emptyDescription="Nhấn 'Ghi nhận chi phí' để thêm khoản chi mới cho tòa nhà."
      />

      {/* Create / Edit Expense Modal */}
      <Modal
        open={modalOpen}
        title={editingExpense ? "Chỉnh sửa khoản chi phí" : "Ghi nhận chi phí mới"}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Khu trọ *</label>
              <select
                disabled={Boolean(editingExpense)}
                value={formState.property_id}
                onChange={(e) => {
                  const pid = Number(e.target.value);
                  setFormState((p) => ({ ...p, property_id: pid, room_id: "" }));
                  void loadRoomsForProperty(pid);
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-60"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Phòng (nếu chi riêng phòng)</label>
              <select
                value={formState.room_id}
                onChange={(e) => setFormState((p) => ({ ...p, room_id: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="">Chi phí chung tòa nhà</option>
                {formRooms.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    Phòng {r.room_number}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Danh mục *</label>
              <select
                value={formState.category}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, category: e.target.value as ExpenseCategory }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Số tiền (VNĐ) *</label>
              <input
                type="number"
                min={1000}
                step={10000}
                required
                value={formState.amount}
                onChange={(e) => setFormState((p) => ({ ...p, amount: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium">Ngày chi *</label>
              <input
                type="date"
                required
                value={formState.expense_date}
                onChange={(e) => setFormState((p) => ({ ...p, expense_date: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium">Nội dung chi tiết *</label>
              <textarea
                rows={3}
                required
                value={formState.description}
                onChange={(e) => setFormState((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-lg border border-input bg-background p-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Hủy
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Đang lưu..." : editingExpense ? "Lưu thay đổi" : "Lưu khoản chi"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa khoản chi phí"
        description={`Bạn có chắc muốn xóa khoản chi "${deleteTarget?.description ?? ""}"?`}
        confirmText="Xóa khoản chi"
        variant="danger"
        isLoading={deleting}
        onConfirm={handleDeleteExpense}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
