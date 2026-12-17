import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  CreditCard,
  Edit3,
  KeyRound,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";

import {
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  Modal,
  ProtectedImage,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { tenantService } from "@/services/tenantService";
import { uploadService } from "@/services/uploadService";
import { useAuth } from "@/stores/authStore";
import type {
  TemporaryResidenceStatus,
  TenantItem,
} from "@/types/domain";
import { generateTempPassword } from "@/utils/formatters";

interface TenantFormState {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  id_card_number: string;
  id_card_front_url: string;
  id_card_back_url: string;
  hometown: string;
  occupation: string;
  emergency_contact: string;
  vehicle_plate: string;
  temporary_residence_status: TemporaryResidenceStatus;
}

const EMPTY_FORM: TenantFormState = {
  full_name: "",
  email: "",
  phone: "",
  password: "",
  id_card_number: "",
  id_card_front_url: "",
  id_card_back_url: "",
  hometown: "",
  occupation: "",
  emergency_contact: "",
  vehicle_plate: "",
  temporary_residence_status: "PENDING",
};

export function TenantsPage() {
  const { selectedPropertyId } = useAuth();
  const toast = useToast();

  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [residenceFilter, setResidenceFilter] = useState<string>("ALL");

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantItem | null>(null);
  const [formState, setFormState] = useState<TenantFormState>(EMPTY_FORM);
  const [uploadingSide, setUploadingSide] = useState<"front" | "back" | null>(null);
  const [saving, setSaving] = useState(false);

  // Created Credentials Modal
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
    role: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // CCCD Lightbox Modal
  const [lightboxTenant, setLightboxTenant] = useState<TenantItem | null>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<TenantItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTenants = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await tenantService.listTenants({
        property_id: selectedPropertyId ?? undefined,
        temporary_residence_status:
          residenceFilter !== "ALL"
            ? (residenceFilter as TemporaryResidenceStatus)
            : undefined,
        search: search.trim() || undefined,
        page,
        page_size: pageSize,
      });
      setTenants(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách khách thuê", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId, residenceFilter, search, page, toast]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  const openCreateModal = () => {
    setEditingTenant(null);
    setFormState(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (tenant: TenantItem) => {
    setEditingTenant(tenant);
    setFormState({
      full_name: tenant.full_name,
      email: tenant.email,
      phone: tenant.phone ?? "",
      password: "",
      id_card_number: tenant.id_card_number,
      id_card_front_url: tenant.id_card_front_url ?? "",
      id_card_back_url: tenant.id_card_back_url ?? "",
      hometown: tenant.hometown ?? "",
      occupation: tenant.occupation ?? "",
      emergency_contact: tenant.emergency_contact ?? "",
      vehicle_plate: tenant.vehicle_plate ?? "",
      temporary_residence_status: tenant.temporary_residence_status,
    });
    setModalOpen(true);
  };

  const handleUploadCccd = async (file: File, side: "front" | "back") => {
    setUploadingSide(side);
    try {
      const uploaded = await uploadService.uploadImage(file, "cccd");
      setFormState((prev) => ({
        ...prev,
        [side === "front" ? "id_card_front_url" : "id_card_back_url"]: uploaded.url,
      }));
      toast.success(`Đã tải ảnh CCCD mặt ${side === "front" ? "trước" : "sau"}`);
    } catch (err: unknown) {
      toast.error("Tải ảnh CCCD thất bại", extractApiErrorMessage(err));
    } finally {
      setUploadingSide(null);
    }
  };

  const handleSaveTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingTenant) {
        await tenantService.updateTenant(editingTenant.id, {
          full_name: formState.full_name.trim(),
          phone: formState.phone.trim() || null,
          id_card_number: formState.id_card_number.trim(),
          id_card_front_url: formState.id_card_front_url.trim() || null,
          id_card_back_url: formState.id_card_back_url.trim() || null,
          hometown: formState.hometown.trim() || null,
          occupation: formState.occupation.trim() || null,
          emergency_contact: formState.emergency_contact.trim() || null,
          vehicle_plate: formState.vehicle_plate.trim() || null,
          temporary_residence_status: formState.temporary_residence_status,
        });
        toast.success(`Đã cập nhật hồ sơ ${formState.full_name}`);
        setModalOpen(false);
      } else {
        const clientPassword = formState.password.trim() || generateTempPassword();
        const created = await tenantService.createTenant({
          full_name: formState.full_name.trim(),
          email: formState.email.trim(),
          phone: formState.phone.trim() || null,
          password: clientPassword,
          id_card_number: formState.id_card_number.trim(),
          id_card_front_url: formState.id_card_front_url.trim() || null,
          id_card_back_url: formState.id_card_back_url.trim() || null,
          hometown: formState.hometown.trim() || null,
          occupation: formState.occupation.trim() || null,
          emergency_contact: formState.emergency_contact.trim() || null,
          vehicle_plate: formState.vehicle_plate.trim() || null,
          temporary_residence_status: formState.temporary_residence_status,
        });
        toast.success(`Đã tạo hồ sơ khách thuê ${created.full_name}`);
        setModalOpen(false);
        setCopied(false);
        setCreatedCredentials({
          email: created.initial_credentials.email,
          password: clientPassword,
          role: created.initial_credentials.role,
        });
      }
      await loadTenants();
    } catch (err: unknown) {
      toast.error("Không thể lưu hồ sơ khách thuê", extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) {
      return;
    }
    const text = `Tài khoản Cổng Khách thuê SmartRent\nEmail: ${createdCredentials.email}\nMật khẩu: ${createdCredentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Đã sao chép thông tin tài khoản vào clipboard");
    } catch {
      toast.warning("Trình duyệt không hỗ trợ tự động sao chép, vui lòng copy thủ công.");
    }
  };

  const handleDeleteTenant = async () => {
    if (!deleteTarget) {
      return;
    }
    setDeleting(true);
    try {
      await tenantService.deleteTenant(deleteTarget.id);
      toast.success(`Đã xóa hồ sơ khách thuê ${deleteTarget.full_name}`);
      setDeleteTarget(null);
      await loadTenants();
    } catch (err: unknown) {
      toast.error("Không thể xóa khách thuê", extractApiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: DataTableColumn<TenantItem>[] = [
    {
      key: "name",
      header: "Khách thuê",
      render: (t) => (
        <div>
          <p className="font-semibold text-foreground">{t.full_name}</p>
          <p className="text-xs text-muted-foreground">
            {t.phone ?? "—"} · {t.email}
          </p>
        </div>
      ),
    },
    {
      key: "cccd",
      header: "CCCD & Ảnh",
      render: (t) => (
        <div className="flex items-center gap-2">
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            {t.id_card_number}
          </code>
          {t.id_card_front_url || t.id_card_back_url ? (
            <button
              type="button"
              onClick={() => setLightboxTenant(t)}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
            >
              <CreditCard className="h-3 w-3" aria-hidden="true" />
              <span>Xem ảnh</span>
            </button>
          ) : null}
        </div>
      ),
    },
    {
      key: "room",
      header: "Phòng đang thuê",
      render: (t) =>
        t.active_room_number ? (
          <div>
            <p className="font-medium text-foreground">Phòng {t.active_room_number}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{t.active_contract_code}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Chưa gắn phòng</span>
        ),
    },
    {
      key: "vehicle",
      header: "Biển số xe & Quê quán",
      render: (t) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">{t.vehicle_plate ?? "Không có xe"}</p>
          <p className="max-w-[180px] truncate text-muted-foreground">{t.hometown ?? "—"}</p>
        </div>
      ),
    },
    {
      key: "residence",
      header: "Tạm trú",
      render: (t) => <StatusBadge status={t.temporary_residence_status} />,
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (t) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openEditModal(t)}
            title="Sửa hồ sơ"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-foreground"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(t)}
            title="Xóa hồ sơ"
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
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Hồ sơ Khách thuê</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản lý thông tin CCCD, đăng ký tạm trú, biển số xe và tài khoản cổng khách thuê.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm khách thuê</span>
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={tenants}
        rowKey={(t) => t.id}
        isLoading={isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo họ tên, SĐT, email hoặc số CCCD..."
        filters={
          <select
            aria-label="Lọc trạng thái tạm trú"
            value={residenceFilter}
            onChange={(e) => {
              setResidenceFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
          >
            <option value="ALL">Tất cả tạm trú</option>
            <option value="REGISTERED">Đã đăng ký tạm trú</option>
            <option value="PENDING">Chờ đăng ký</option>
            <option value="EXPIRED">Đã hết hạn</option>
          </select>
        }
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        totalPages={Math.ceil(totalItems / pageSize)}
        onPageChange={setPage}
        emptyTitle="Chưa có hồ sơ khách thuê"
        emptyDescription="Thêm khách thuê mới để tự động cấp tài khoản cổng khách thuê và gán hợp đồng."
      />

      {/* Add / Edit Tenant Modal */}
      <Modal
        open={modalOpen}
        title={editingTenant ? `Cập nhật hồ sơ: ${editingTenant.full_name}` : "Thêm khách thuê mới"}
        description={
          editingTenant
            ? undefined
            : "Hệ thống tự động tạo tài khoản đăng nhập role TENANT để bàn giao cho khách."
        }
        size="lg"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveTenant} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Họ và tên *</label>
              <input
                required
                value={formState.full_name}
                onChange={(e) => setFormState((p) => ({ ...p, full_name: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Số điện thoại</label>
              <input
                value={formState.phone}
                onChange={(e) => setFormState((p) => ({ ...p, phone: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Email đăng nhập *</label>
              <input
                type="email"
                required
                disabled={Boolean(editingTenant)}
                value={formState.email}
                onChange={(e) => setFormState((p) => ({ ...p, email: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-60"
              />
            </div>

            {!editingTenant ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Mật khẩu (bỏ trống để tự sinh ngẫu nhiên)
                </label>
                <input
                  type="text"
                  minLength={6}
                  maxLength={128}
                  value={formState.password}
                  onChange={(e) => setFormState((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Tự sinh ngẫu nhiên nếu để trống"
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Số CCCD *</label>
              <input
                required
                minLength={9}
                maxLength={20}
                value={formState.id_card_number}
                onChange={(e) => setFormState((p) => ({ ...p, id_card_number: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Trạng thái tạm trú</label>
              <select
                value={formState.temporary_residence_status}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    temporary_residence_status: e.target.value as TemporaryResidenceStatus,
                  }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="PENDING">Chờ đăng ký</option>
                <option value="REGISTERED">Đã đăng ký tạm trú</option>
                <option value="EXPIRED">Đã hết hạn</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Biển số xe</label>
              <input
                value={formState.vehicle_plate}
                onChange={(e) => setFormState((p) => ({ ...p, vehicle_plate: e.target.value }))}
                placeholder="29E2-415.88"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Nghề nghiệp</label>
              <input
                value={formState.occupation}
                onChange={(e) => setFormState((p) => ({ ...p, occupation: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Quê quán / Địa chỉ thường trú</label>
              <input
                value={formState.hometown}
                onChange={(e) => setFormState((p) => ({ ...p, hometown: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Liên hệ khẩn cấp</label>
              <input
                value={formState.emergency_contact}
                onChange={(e) => setFormState((p) => ({ ...p, emergency_contact: e.target.value }))}
                placeholder="Họ tên người thân - Số điện thoại"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            {/* CCCD Upload */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Ảnh CCCD mặt trước</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingSide === "front" ? "Đang tải..." : "Chọn ảnh"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleUploadCccd(file, "front");
                      }
                    }}
                  />
                </label>
                {formState.id_card_front_url ? (
                  <span className="truncate text-xs text-emerald-700">Đã có ảnh</span>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Ảnh CCCD mặt sau</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingSide === "back" ? "Đang tải..." : "Chọn ảnh"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleUploadCccd(file, "back");
                      }
                    }}
                  />
                </label>
                {formState.id_card_back_url ? (
                  <span className="truncate text-xs text-emerald-700">Đã có ảnh</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Hủy
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Đang lưu..." : editingTenant ? "Lưu thay đổi" : "Tạo khách thuê"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Handover Credentials Modal */}
      <Modal
        open={Boolean(createdCredentials)}
        title="Thông tin tài khoản Cổng Khách thuê"
        description="Sao chép thông tin dưới đây để gửi cho khách thuê đăng nhập ứng dụng."
        onClose={() => setCreatedCredentials(null)}
        footer={
          <>
            <Button variant="outline" onClick={() => setCreatedCredentials(null)}>
              Đóng
            </Button>
            <Button onClick={() => void handleCopyCredentials()}>
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copied ? "Đã sao chép" : "Sao chép thông tin"}</span>
            </Button>
          </>
        }
      >
        {createdCredentials ? (
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold text-indigo-800">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>Tài khoản đã được kích hoạt ({createdCredentials.role})</span>
            </div>
            <div className="space-y-1.5 rounded-lg border border-border bg-card p-3 font-mono text-xs">
              <p>
                <span className="text-muted-foreground">Email: </span>
                <strong className="text-foreground">{createdCredentials.email}</strong>
              </p>
              <p>
                <span className="text-muted-foreground">Mật khẩu: </span>
                <strong className="text-foreground">{createdCredentials.password}</strong>
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* CCCD Lightbox Modal */}
      <Modal
        open={Boolean(lightboxTenant)}
        title={lightboxTenant ? `Ảnh CCCD — ${lightboxTenant.full_name}` : ""}
        description={lightboxTenant ? `Số CCCD: ${lightboxTenant.id_card_number}` : undefined}
        size="xl"
        onClose={() => setLightboxTenant(null)}
      >
        {lightboxTenant ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">Mặt trước</p>
              {lightboxTenant.id_card_front_url ? (
                <ProtectedImage
                  src={lightboxTenant.id_card_front_url}
                  alt="CCCD mặt trước"
                  className="max-h-96 w-full rounded-lg border border-border bg-slate-100 object-contain"
                />
              ) : (
                <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                  Chưa tải ảnh mặt trước
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">Mặt sau</p>
              {lightboxTenant.id_card_back_url ? (
                <ProtectedImage
                  src={lightboxTenant.id_card_back_url}
                  alt="CCCD mặt sau"
                  className="max-h-96 w-full rounded-lg border border-border bg-slate-100 object-contain"
                />
              ) : (
                <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                  Chưa tải ảnh mặt sau
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Xóa hồ sơ ${deleteTarget?.full_name ?? ""}`}
        description="Hồ sơ khách thuê chỉ xóa được khi chưa phát sinh hợp đồng thuê hoặc hóa đơn lịch sử."
        confirmText="Xóa hồ sơ"
        variant="danger"
        isLoading={deleting}
        onConfirm={handleDeleteTenant}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
