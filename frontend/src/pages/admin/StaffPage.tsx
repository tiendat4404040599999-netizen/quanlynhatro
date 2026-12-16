import { useCallback, useEffect, useState } from "react";
import { Edit3, Lock, Plus, Shield, Unlock, UserPlus } from "lucide-react";

import {
  ConfirmDialog,
  CurrencyDisplay,
  DataTable,
  type DataTableColumn,
  Modal,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { staffService } from "@/services/staffService";
import { useAuth } from "@/stores/authStore";
import type {
  PropertySummary,
  StaffAssignmentInput,
  StaffItem,
  StaffPermissions,
} from "@/types/domain";

interface MatrixRowState {
  enabled: boolean;
  position: string;
  salary: number;
  permissions: StaffPermissions;
}

const DEFAULT_PERMS: StaffPermissions = {
  collect_payment: true,
  record_utilities: true,
  handle_tickets: true,
  manage_rooms: true,
};

function buildMatrixFromProperties(
  properties: PropertySummary[],
  existingStaff?: StaffItem | null,
): Record<number, MatrixRowState> {
  const byPropId = new Map(existingStaff?.assignments.map((a) => [a.property_id, a]) ?? []);
  const matrix: Record<number, MatrixRowState> = {};

  for (const prop of properties) {
    const existing = byPropId.get(prop.id);
    matrix[prop.id] = existing
      ? {
          enabled: true,
          position: existing.position,
          salary: Number(existing.salary),
          permissions: {
            collect_payment: Boolean(existing.permissions_json.collect_payment),
            record_utilities: Boolean(existing.permissions_json.record_utilities),
            handle_tickets: Boolean(existing.permissions_json.handle_tickets),
            manage_rooms: Boolean(existing.permissions_json.manage_rooms),
          },
        }
      : {
          enabled: false,
          position: "Quản lý",
          salary: 8000000,
          permissions: { ...DEFAULT_PERMS },
        };
  }
  return matrix;
}

function matrixToPayload(matrix: Record<number, MatrixRowState>): StaffAssignmentInput[] {
  return Object.entries(matrix)
    .filter(([, row]) => row.enabled)
    .map(([propIdStr, row]) => ({
      property_id: Number(propIdStr),
      position: row.position.trim() || "Nhân viên",
      salary: Number(row.salary) || 0,
      permissions: row.permissions,
    }));
}

const PERMISSION_LABELS: { key: keyof StaffPermissions; label: string }[] = [
  { key: "collect_payment", label: "Thu tiền & Hóa đơn" },
  { key: "record_utilities", label: "Chốt điện nước" },
  { key: "handle_tickets", label: "Xử lý ticket" },
  { key: "manage_rooms", label: "Quản lý phòng & TS" },
];

export function StaffPage() {
  const { properties } = useAuth();
  const toast = useToast();

  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Create Staff Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    password: "",
  });
  const [createMatrix, setCreateMatrix] = useState<Record<number, MatrixRowState>>({});
  const [creating, setCreating] = useState(false);

  // Edit Info Modal
  const [editTarget, setEditTarget] = useState<StaffItem | null>(null);
  const [editForm, setEditForm] = useState({ full_name: "", phone: "", new_password: "" });
  const [savingEdit, setSavingEdit] = useState(false);

  // Assignment Matrix Modal
  const [assignTarget, setAssignTarget] = useState<StaffItem | null>(null);
  const [assignMatrix, setAssignMatrix] = useState<Record<number, MatrixRowState>>({});
  const [savingAssign, setSavingAssign] = useState(false);

  // Lock / Unlock Confirm
  const [statusTarget, setStatusTarget] = useState<StaffItem | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const loadStaff = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await staffService.listStaff({
        is_active:
          statusFilter === "ALL" ? undefined : statusFilter === "ACTIVE",
        search: search.trim() || undefined,
        page,
        page_size: pageSize,
      });
      setStaffList(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách nhân viên", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [search, statusFilter, page, toast]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const openCreateModal = () => {
    setCreateForm({ full_name: "", email: "", phone: "", password: "" });
    setCreateMatrix(buildMatrixFromProperties(properties));
    setCreateOpen(true);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await staffService.createStaff({
        full_name: createForm.full_name.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim() || null,
        password: createForm.password,
        assignments: matrixToPayload(createMatrix),
      });
      toast.success(`Đã tạo tài khoản nhân viên ${createForm.full_name}`);
      setCreateOpen(false);
      await loadStaff();
    } catch (err: unknown) {
      toast.error("Không thể tạo nhân viên", extractApiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (staff: StaffItem) => {
    setEditTarget(staff);
    setEditForm({
      full_name: staff.full_name,
      phone: staff.phone ?? "",
      new_password: "",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) {
      return;
    }
    setSavingEdit(true);
    try {
      await staffService.updateStaff(editTarget.id, {
        full_name: editForm.full_name.trim(),
        phone: editForm.phone.trim() || null,
        new_password: editForm.new_password.trim() || null,
      });
      toast.success(`Đã cập nhật hồ sơ ${editForm.full_name}`);
      setEditTarget(null);
      await loadStaff();
    } catch (err: unknown) {
      toast.error("Cập nhật thông tin thất bại", extractApiErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const openAssignModal = (staff: StaffItem) => {
    setAssignTarget(staff);
    setAssignMatrix(buildMatrixFromProperties(properties, staff));
  };

  const handleSaveAssignments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget) {
      return;
    }
    setSavingAssign(true);
    try {
      await staffService.updateStaffAssignments(assignTarget.id, matrixToPayload(assignMatrix));
      toast.success(`Đã cập nhật phân quyền cho ${assignTarget.full_name}`);
      setAssignTarget(null);
      await loadStaff();
    } catch (err: unknown) {
      toast.error("Cập nhật phân quyền thất bại", extractApiErrorMessage(err));
    } finally {
      setSavingAssign(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) {
      return;
    }
    setTogglingStatus(true);
    try {
      const nextActive = !statusTarget.is_active;
      await staffService.updateStaffStatus(statusTarget.id, nextActive);
      toast.success(
        nextActive
          ? `Đã mở khóa tài khoản ${statusTarget.full_name}`
          : `Đã khóa tài khoản ${statusTarget.full_name}`,
      );
      setStatusTarget(null);
      await loadStaff();
    } catch (err: unknown) {
      toast.error("Không thể thay đổi trạng thái nhân viên", extractApiErrorMessage(err));
    } finally {
      setTogglingStatus(false);
    }
  };

  const renderPermissionMatrix = (
    matrix: Record<number, MatrixRowState>,
    setMatrix: React.Dispatch<React.SetStateAction<Record<number, MatrixRowState>>>,
  ) => (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-foreground">
        Phân công khu trọ & Ma trận quyền chi tiết
      </p>
      {properties.length === 0 ? (
        <p className="text-xs text-muted-foreground">Chưa có khu trọ nào để phân công.</p>
      ) : (
        <div className="space-y-3">
          {properties.map((prop) => {
            const row = matrix[prop.id];
            if (!row) {
              return null;
            }
            return (
              <div
                key={prop.id}
                className="rounded-xl border border-border bg-slate-50/60 p-3.5 space-y-3"
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      onChange={(e) =>
                        setMatrix((prev) => ({
                          ...prev,
                          [prop.id]: { ...prev[prop.id], enabled: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{prop.name}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">{prop.total_rooms} phòng</span>
                </label>

                {row.enabled ? (
                  <div className="space-y-3 border-t border-border pt-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">
                          Chức vụ
                        </label>
                        <input
                          value={row.position}
                          onChange={(e) =>
                            setMatrix((prev) => ({
                              ...prev,
                              [prop.id]: { ...prev[prop.id], position: e.target.value },
                            }))
                          }
                          placeholder="Quản lý / Kế toán / Kỹ thuật"
                          className="h-8 w-full rounded-md border border-input bg-card px-2.5 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">
                          Mức lương (VNĐ)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={500000}
                          value={row.salary}
                          onChange={(e) =>
                            setMatrix((prev) => ({
                              ...prev,
                              [prop.id]: { ...prev[prop.id], salary: Number(e.target.value) },
                            }))
                          }
                          className="h-8 w-full rounded-md border border-input bg-card px-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {PERMISSION_LABELS.map((perm) => (
                        <label
                          key={perm.key}
                          className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={row.permissions[perm.key]}
                            onChange={(e) =>
                              setMatrix((prev) => ({
                                ...prev,
                                [prop.id]: {
                                  ...prev[prop.id],
                                  permissions: {
                                    ...prev[prop.id].permissions,
                                    [perm.key]: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                          />
                          <span>{perm.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const columns: DataTableColumn<StaffItem>[] = [
    {
      key: "name",
      header: "Nhân viên",
      render: (s) => (
        <div>
          <p className="font-semibold text-foreground">{s.full_name}</p>
          <p className="text-xs text-muted-foreground">
            {s.email} {s.phone ? `· ${s.phone}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "assignments",
      header: "Khu trọ & Chức vụ phụ trách",
      render: (s) =>
        s.assignments.length === 0 ? (
          <span className="text-xs text-muted-foreground">Chưa phân công khu trọ</span>
        ) : (
          <div className="space-y-1">
            {s.assignments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                  {a.property_name ?? `Khu #${a.property_id}`}
                </span>
                <span className="text-slate-600">({a.position})</span>
              </div>
            ))}
          </div>
        ),
    },
    {
      key: "salary",
      header: "Tổng lương",
      align: "right",
      render: (s) => {
        const totalSalary = s.assignments.reduce((sum, a) => sum + Number(a.salary || 0), 0);
        return <CurrencyDisplay amount={totalSalary} />;
      },
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (s) => (
        <StatusBadge
          status={s.is_active ? "ACTIVE" : "EXPIRED"}
          label={s.is_active ? "Đang hoạt động" : "Đã khóa"}
        />
      ),
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (s) => (
        <div className="flex items-center justify-end gap-1">
          <Button variant="outline" size="sm" onClick={() => openAssignModal(s)}>
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Phân quyền</span>
          </Button>
          <button
            type="button"
            onClick={() => openEditModal(s)}
            title="Sửa thông tin"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-foreground"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setStatusTarget(s)}
            title={s.is_active ? "Khóa tài khoản" : "Mở khóa tài khoản"}
            className={
              s.is_active
                ? "rounded-md p-1.5 text-rose-600 hover:bg-rose-50"
                : "rounded-md p-1.5 text-emerald-600 hover:bg-emerald-50"
            }
          >
            {s.is_active ? (
              <Lock className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Unlock className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Quản lý Nhân viên</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tạo tài khoản nhân viên, gán khu trọ phụ trách, mức lương và phân quyền thao tác chi tiết.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm nhân viên</span>
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={staffList}
        rowKey={(s) => s.id}
        isLoading={isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo tên, email, SĐT nhân viên..."
        filters={
          <select
            aria-label="Lọc trạng thái tài khoản"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="LOCKED">Đã khóa</option>
          </select>
        }
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        totalPages={Math.ceil(totalItems / pageSize)}
        onPageChange={setPage}
        emptyTitle="Chưa có nhân viên nào"
        emptyDescription="Tạo tài khoản nhân viên để phân công quản lý theo từng cơ sở nhà trọ."
      />

      {/* Create Staff Modal */}
      <Modal
        open={createOpen}
        title="Tạo tài khoản nhân viên mới"
        description="Nhân viên sẽ chỉ nhìn thấy dữ liệu của các khu trọ được tích chọn bên dưới."
        size="lg"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateStaff} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Họ và tên *</label>
              <input
                required
                value={createForm.full_name}
                onChange={(e) => setCreateForm((p) => ({ ...p, full_name: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Số điện thoại</label>
              <input
                value={createForm.phone}
                onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Email đăng nhập *</label>
              <input
                type="email"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Mật khẩu khởi tạo *</label>
              <input
                type="password"
                minLength={6}
                required
                value={createForm.password}
                onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>
          </div>

          {renderPermissionMatrix(createMatrix, setCreateMatrix)}

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Hủy
            </Button>
            <Button type="submit" disabled={creating}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{creating ? "Đang tạo..." : "Tạo nhân viên"}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Staff Info Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Cập nhật nhân viên: ${editTarget.full_name}` : ""}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Họ và tên *</label>
            <input
              required
              value={editForm.full_name}
              onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Số điện thoại</label>
            <input
              value={editForm.phone}
              onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Đặt lại mật khẩu mới (bỏ trống nếu giữ nguyên)
            </label>
            <input
              type="password"
              minLength={6}
              value={editForm.new_password}
              onChange={(e) => setEditForm((p) => ({ ...p, new_password: e.target.value }))}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              Hủy
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assignments & Permissions Matrix Modal */}
      <Modal
        open={Boolean(assignTarget)}
        title={assignTarget ? `Phân quyền: ${assignTarget.full_name}` : ""}
        description="Cập nhật danh sách khu trọ phụ trách, chức vụ, lương và quyền hạn chi tiết."
        size="lg"
        onClose={() => setAssignTarget(null)}
      >
        <form onSubmit={handleSaveAssignments} className="space-y-4">
          {renderPermissionMatrix(assignMatrix, setAssignMatrix)}

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setAssignTarget(null)} disabled={savingAssign}>
              Hủy
            </Button>
            <Button type="submit" disabled={savingAssign}>
              {savingAssign ? "Đang lưu..." : "Lưu phân quyền"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lock / Unlock Confirm */}
      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget?.is_active ? "Khóa tài khoản nhân viên" : "Mở khóa tài khoản nhân viên"
        }
        description={
          statusTarget?.is_active
            ? `Nhân viên "${statusTarget.full_name}" sẽ không thể đăng nhập hoặc gọi API ngay sau khi bị khóa.`
            : `Khôi phục quyền đăng nhập cho nhân viên "${statusTarget?.full_name ?? ""}"?`
        }
        confirmText={statusTarget?.is_active ? "Khóa tài khoản" : "Mở khóa"}
        variant={statusTarget?.is_active ? "danger" : "default"}
        isLoading={togglingStatus}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
