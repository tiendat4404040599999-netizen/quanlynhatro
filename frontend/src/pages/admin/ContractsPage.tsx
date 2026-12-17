import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  Printer,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";

import {
  CurrencyDisplay,
  DataTable,
  type DataTableColumn,
  Modal,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { assetService } from "@/services/assetService";
import { contractService } from "@/services/contractService";
import { invoiceService } from "@/services/invoiceService";
import { roomService } from "@/services/roomService";
import { tenantService } from "@/services/tenantService";
import { useAuth } from "@/stores/authStore";
import type {
  AssetItem,
  ContractItem,
  ContractStatus,
  ContractTerminationSettlement,
  CoTenantInfo,
  RoomItem,
  TenantItem,
} from "@/types/domain";
import { cn } from "@/utils/cn";
import { generateTempPassword } from "@/utils/formatters";

const WIZARD_STEPS = [
  "1. Chọn phòng",
  "2. Khách thuê & Ở ghép",
  "3. Điều khoản & Giá",
  "4. Tài sản bàn giao",
];

export function ContractsPage() {
  const { user, properties, selectedPropertyId, refreshProperties } = useAuth();
  const toast = useToast();

  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [expiringOnly, setExpiringOnly] = useState(false);

  // 4-Step Wizard State
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardPropertyId, setWizardPropertyId] = useState<number>(
    () => selectedPropertyId ?? properties[0]?.id ?? 0,
  );
  const [availableRooms, setAvailableRooms] = useState<RoomItem[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number>(0);
  const [tenantOptions, setTenantOptions] = useState<TenantItem[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<number>(0);
  const [quickTenantMode, setQuickTenantMode] = useState(false);
  const [quickTenantForm, setQuickTenantForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    id_card_number: "",
  });
  const [coTenants, setCoTenants] = useState<CoTenantInfo[]>([]);
  const [termsForm, setTermsForm] = useState({
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10),
    monthly_rent: 0,
    deposit_amount: 0,
    payment_day: 5,
    electricity_price: 3800,
    water_price: 28000,
    wifi: 100000,
    trash: 30000,
    parking: 100000,
    cleaning: 50000,
    notes: "",
  });
  const [roomAssetsPreview, setRoomAssetsPreview] = useState<AssetItem[]>([]);
  const [creatingContract, setCreatingContract] = useState(false);

  // Print / View Contract Modal
  const [printContract, setPrintContract] = useState<ContractItem | null>(null);

  // Renew Modal
  const [renewTarget, setRenewTarget] = useState<ContractItem | null>(null);
  const [renewForm, setRenewForm] = useState({
    new_end_date: "",
    new_monthly_rent: 0,
    notes: "",
  });
  const [renewing, setRenewing] = useState(false);

  // Terminate Modal
  const [terminateTarget, setTerminateTarget] = useState<ContractItem | null>(null);
  const [unpaidDebtEstimate, setUnpaidDebtEstimate] = useState(0);
  const [unpaidCodesEstimate, setUnpaidCodesEstimate] = useState<string[]>([]);
  const [terminateForm, setTerminateForm] = useState({
    termination_date: new Date().toISOString().slice(0, 10),
    damage_deduction: 0,
    other_deduction: 0,
    notes: "",
  });
  const [terminating, setTerminating] = useState(false);
  const [settlementResult, setSettlementResult] = useState<ContractTerminationSettlement | null>(
    null,
  );

  const loadContracts = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await contractService.listContracts({
        property_id: selectedPropertyId ?? undefined,
        status: statusFilter !== "ALL" ? (statusFilter as ContractStatus) : undefined,
        expiring_within_days: expiringOnly ? 30 : undefined,
        search: search.trim() || undefined,
        page,
        page_size: pageSize,
      });
      setContracts(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách hợp đồng", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId, statusFilter, expiringOnly, search, page, toast]);

  useEffect(() => {
    void loadContracts();
  }, [loadContracts]);

  const loadWizardRooms = useCallback(async (propId: number) => {
    if (!propId) {
      setAvailableRooms([]);
      return;
    }
    try {
      const [avail, reserved] = await Promise.all([
        roomService.listRooms({ property_id: propId, status: "AVAILABLE", page: 1, page_size: 100 }),
        roomService.listRooms({ property_id: propId, status: "RESERVED", page: 1, page_size: 100 }),
      ]);
      const combined = [...avail.items, ...reserved.items];
      setAvailableRooms(combined);
      if (combined.length > 0) {
        const first = combined[0];
        setSelectedRoomId(first.id);
        const prop = properties.find((p) => p.id === propId);
        setTermsForm((prev) => ({
          ...prev,
          monthly_rent: Number(first.base_rent),
          deposit_amount: Number(first.base_rent),
          electricity_price: prop ? Number(prop.default_electricity_price) : prev.electricity_price,
          water_price: prop ? Number(prop.default_water_price) : prev.water_price,
        }));
      } else {
        setSelectedRoomId(0);
      }
    } catch {
      setAvailableRooms([]);
    }
  }, [properties]);

  const openWizard = async () => {
    const defaultProp = selectedPropertyId ?? properties[0]?.id ?? 0;
    setWizardPropertyId(defaultProp);
    setWizardStep(1);
    setQuickTenantMode(false);
    setCoTenants([]);
    setWizardOpen(true);
    await Promise.all([
      loadWizardRooms(defaultProp),
      tenantService.listTenants({ page: 1, page_size: 100 }).then((r) => {
        setTenantOptions(r.items);
        if (r.items.length > 0) {
          setSelectedTenantId(r.items[0].id);
        }
      }),
    ]);
  };

  useEffect(() => {
    if (!wizardOpen || !selectedRoomId) {
      setRoomAssetsPreview([]);
      return;
    }
    const chosen = availableRooms.find((r) => r.id === selectedRoomId);
    if (chosen) {
      setTermsForm((prev) => ({
        ...prev,
        monthly_rent: Number(chosen.base_rent),
        deposit_amount: Number(chosen.base_rent),
      }));
    }
    void assetService
      .listAssets({ room_id: selectedRoomId, page: 1, page_size: 50 })
      .then((res) => setRoomAssetsPreview(res.items))
      .catch(() => setRoomAssetsPreview([]));
  }, [wizardOpen, selectedRoomId, availableRooms]);

  const handleCreateContractSubmit = async () => {
    setCreatingContract(true);
    try {
      let targetTenantId = selectedTenantId;
      if (quickTenantMode) {
        const clientPassword = generateTempPassword();
        const createdTenant = await tenantService.createTenant({
          full_name: quickTenantForm.full_name.trim(),
          email: quickTenantForm.email.trim(),
          phone: quickTenantForm.phone.trim() || null,
          password: clientPassword,
          id_card_number: quickTenantForm.id_card_number.trim(),
          temporary_residence_status: "PENDING",
        });
        targetTenantId = createdTenant.id;
        toast.info(
          `Đã tạo nhanh tài khoản ${createdTenant.initial_credentials.email}`,
          `Mật khẩu tạm thời (lưu lại để bàn giao): ${clientPassword}`,
        );
      }

      const created = await contractService.createContract({
        room_id: selectedRoomId,
        tenant_id: targetTenantId,
        co_tenants_json: coTenants.filter((c) => c.full_name.trim()),
        start_date: termsForm.start_date,
        end_date: termsForm.end_date,
        monthly_rent: Number(termsForm.monthly_rent),
        deposit_amount: Number(termsForm.deposit_amount),
        payment_day: Number(termsForm.payment_day),
        electricity_price: Number(termsForm.electricity_price),
        water_price: Number(termsForm.water_price),
        service_fees_json: {
          wifi: Number(termsForm.wifi) || 0,
          trash: Number(termsForm.trash) || 0,
          parking: Number(termsForm.parking) || 0,
          cleaning: Number(termsForm.cleaning) || 0,
        },
        notes: termsForm.notes.trim() || null,
      });

      toast.success(`Đã kích hoạt hợp đồng ${created.contract_code}`);
      setWizardOpen(false);
      await Promise.all([loadContracts(), refreshProperties()]);
    } catch (err: unknown) {
      toast.error("Tạo hợp đồng thất bại", extractApiErrorMessage(err));
    } finally {
      setCreatingContract(false);
    }
  };

  const openRenewModal = (contract: ContractItem) => {
    const endDateObj = new Date(contract.end_date);
    endDateObj.setMonth(endDateObj.getMonth() + 6);
    setRenewTarget(contract);
    setRenewForm({
      new_end_date: endDateObj.toISOString().slice(0, 10),
      new_monthly_rent: Number(contract.monthly_rent),
      notes: "",
    });
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) {
      return;
    }
    setRenewing(true);
    try {
      const updated = await contractService.renewContract(renewTarget.id, {
        new_end_date: renewForm.new_end_date,
        new_monthly_rent: Number(renewForm.new_monthly_rent),
        notes: renewForm.notes.trim() || null,
      });
      toast.success(`Đã gia hạn hợp đồng ${updated.contract_code}`);
      setRenewTarget(null);
      await loadContracts();
    } catch (err: unknown) {
      toast.error("Gia hạn hợp đồng thất bại", extractApiErrorMessage(err));
    } finally {
      setRenewing(false);
    }
  };

  const openTerminateModal = async (contract: ContractItem) => {
    setTerminateTarget(contract);
    setSettlementResult(null);
    setTerminateForm({
      termination_date: new Date().toISOString().slice(0, 10),
      damage_deduction: 0,
      other_deduction: 0,
      notes: "",
    });
    try {
      const invRes = await invoiceService.listInvoices({
        room_id: contract.room_id,
        page: 1,
        page_size: 50,
      });
      const unpaid = invRes.items.filter(
        (i) => i.contract_id === contract.id && i.status !== "PAID",
      );
      const totalDebt = unpaid.reduce((s, i) => s + Number(i.remaining_amount || 0), 0);
      setUnpaidDebtEstimate(totalDebt);
      setUnpaidCodesEstimate(unpaid.map((i) => i.invoice_code));
    } catch {
      setUnpaidDebtEstimate(0);
      setUnpaidCodesEstimate([]);
    }
  };

  const handleConfirmTerminate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminateTarget) {
      return;
    }
    setTerminating(true);
    try {
      const result = await contractService.terminateContract(terminateTarget.id, {
        termination_date: terminateForm.termination_date,
        damage_deduction: Number(terminateForm.damage_deduction) || 0,
        other_deduction: Number(terminateForm.other_deduction) || 0,
        notes: terminateForm.notes.trim() || null,
      });
      setSettlementResult(result);
      toast.success(`Đã thanh lý hợp đồng ${terminateTarget.contract_code}`);
      await Promise.all([loadContracts(), refreshProperties()]);
    } catch (err: unknown) {
      toast.error("Thanh lý hợp đồng thất bại", extractApiErrorMessage(err));
    } finally {
      setTerminating(false);
    }
  };

  const estimatedSettlement = useMemo(() => {
    if (!terminateTarget) {
      return 0;
    }
    const deposit = Number(terminateTarget.deposit_amount || 0);
    return (
      deposit -
      unpaidDebtEstimate -
      Number(terminateForm.damage_deduction || 0) -
      Number(terminateForm.other_deduction || 0)
    );
  }, [terminateTarget, unpaidDebtEstimate, terminateForm]);

  const columns: DataTableColumn<ContractItem>[] = [
    {
      key: "code",
      header: "Mã hợp đồng",
      render: (c) => (
        <div>
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            {c.contract_code}
          </code>
          <p className="mt-0.5 text-xs text-muted-foreground">{c.property_name}</p>
        </div>
      ),
    },
    {
      key: "room_tenant",
      header: "Phòng & Khách thuê",
      render: (c) => (
        <div>
          <p className="font-semibold text-foreground">
            Phòng {c.room_number} — {c.tenant_name}
          </p>
          <p className="text-xs text-muted-foreground">
            {c.tenant_phone ?? "—"}
            {c.co_tenants_json.length > 0 ? ` (+${c.co_tenants_json.length} ở ghép)` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Thời hạn",
      render: (c) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">
            {c.start_date} đến {c.end_date}
          </p>
          {c.is_expiring_soon && c.days_until_expiry !== null ? (
            <p className="font-semibold text-amber-700">Còn {c.days_until_expiry} ngày</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "rent",
      header: "Giá thuê / Cọc",
      align: "right",
      render: (c) => (
        <div className="text-xs">
          <p className="font-semibold text-foreground">
            <CurrencyDisplay amount={c.monthly_rent} />
          </p>
          <p className="text-muted-foreground">
            Cọc: <CurrencyDisplay amount={c.deposit_amount} />
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (c) => <StatusBadge status={c.status} />,
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (c) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setPrintContract(c)}
            title="Xem & In hợp đồng / bàn giao"
            className="rounded-md p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
          </button>
          {c.status !== "TERMINATED" ? (
            <>
              <button
                type="button"
                onClick={() => openRenewModal(c)}
                title="Gia hạn hợp đồng"
                className="rounded-md p-1.5 text-emerald-700 hover:bg-emerald-50"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => void openTerminateModal(c)}
                title="Thanh lý hợp đồng"
                className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50"
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Quản lý Hợp đồng</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Lập hợp đồng thuê phòng, bàn giao tài sản tự động, gia hạn và quyết toán thanh lý cọc.
          </p>
        </div>

        <Button onClick={() => void openWizard()} disabled={properties.length === 0}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Lập hợp đồng mới</span>
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={contracts}
        rowKey={(c) => c.id}
        isLoading={isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo mã HĐ, số phòng, tên khách..."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc trạng thái hợp đồng"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang hiệu lực</option>
              <option value="EXPIRING_SOON">Sắp hết hạn (&lt; 30 ngày)</option>
              <option value="EXPIRED">Đã hết hạn</option>
              <option value="TERMINATED">Đã thanh lý</option>
            </select>

            <label className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={expiringOnly}
                onChange={(e) => {
                  setExpiringOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-3.5 w-3.5 rounded text-indigo-600"
              />
              <span>Sắp hết hạn (&lt; 30 ngày)</span>
            </label>
          </div>
        }
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        totalPages={Math.ceil(totalItems / pageSize)}
        onPageChange={setPage}
        emptyTitle="Chưa có hợp đồng phù hợp"
        emptyDescription="Nhấn 'Lập hợp đồng mới' để ký hợp đồng cho các phòng trống."
      />

      {/* 4-Step Contract Wizard Modal */}
      <Modal
        open={wizardOpen}
        title="Lập hợp đồng thuê phòng mới"
        size="xl"
        onClose={() => setWizardOpen(false)}
      >
        <div className="space-y-6">
          {/* Stepper Bar */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {WIZARD_STEPS.map((label, idx) => {
              const stepNum = idx + 1;
              const active = stepNum === wizardStep;
              const done = stepNum < wizardStep;
              return (
                <div
                  key={label}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-xs font-medium",
                    active
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : done
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-border bg-slate-50 text-muted-foreground",
                  )}
                >
                  {label}
                </div>
              );
            })}
          </div>

          {wizardStep === 1 ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Chọn khu trọ *</label>
                <select
                  value={wizardPropertyId}
                  onChange={(e) => {
                    const pid = Number(e.target.value);
                    setWizardPropertyId(pid);
                    void loadWizardRooms(pid);
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground">
                  Chọn phòng trống / đã cọc ({availableRooms.length} phòng khả dụng) *
                </label>
                {availableRooms.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                    Khu trọ này hiện không còn phòng trống (AVAILABLE hoặc RESERVED).
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {availableRooms.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRoomId(r.id)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition-colors",
                          selectedRoomId === r.id
                            ? "border-indigo-600 bg-indigo-50/70"
                            : "border-border hover:bg-slate-50",
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-foreground">{r.room_number}</span>
                          <StatusBadge status={r.status} showDot={false} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Tầng {r.floor} · {r.area_sqm} m²
                        </p>
                        <p className="mt-1.5 text-xs font-semibold text-indigo-700">
                          <CurrencyDisplay amount={r.base_rent} /> /tháng
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {wizardStep === 2 ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">Khách thuê đại diện</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setQuickTenantMode((prev) => !prev)}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{quickTenantMode ? "Chọn khách có sẵn" : "Tạo nhanh khách mới"}</span>
                </Button>
              </div>

              {quickTenantMode ? (
                <div className="grid gap-3 rounded-xl border border-border bg-slate-50/70 p-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Họ và tên *</label>
                    <input
                      value={quickTenantForm.full_name}
                      onChange={(e) =>
                        setQuickTenantForm((p) => ({ ...p, full_name: e.target.value }))
                      }
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Email đăng nhập *</label>
                    <input
                      type="email"
                      value={quickTenantForm.email}
                      onChange={(e) => setQuickTenantForm((p) => ({ ...p, email: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Số điện thoại</label>
                    <input
                      value={quickTenantForm.phone}
                      onChange={(e) => setQuickTenantForm((p) => ({ ...p, phone: e.target.value }))}
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Số CCCD *</label>
                    <input
                      value={quickTenantForm.id_card_number}
                      onChange={(e) =>
                        setQuickTenantForm((p) => ({ ...p, id_card_number: e.target.value }))
                      }
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 font-mono text-sm"
                    />
                  </div>
                </div>
              ) : (
                <select
                  value={selectedTenantId}
                  onChange={(e) => setSelectedTenantId(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {tenantOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} — {t.phone ?? t.email} (CCCD: {t.id_card_number})
                    </option>
                  ))}
                </select>
              )}

              <div className="space-y-2 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-foreground">Người ở ghép (tùy chọn)</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCoTenants((prev) => [
                        ...prev,
                        { full_name: "", phone: "", id_card_number: "" },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Thêm người ở ghép</span>
                  </Button>
                </div>

                {coTenants.map((co, idx) => (
                  <div key={idx} className="grid gap-2 sm:grid-cols-4">
                    <input
                      placeholder="Họ tên"
                      value={co.full_name}
                      onChange={(e) =>
                        setCoTenants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, full_name: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-9 rounded-lg border border-input px-2.5 text-xs"
                    />
                    <input
                      placeholder="SĐT"
                      value={co.phone ?? ""}
                      onChange={(e) =>
                        setCoTenants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, phone: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-9 rounded-lg border border-input px-2.5 text-xs"
                    />
                    <input
                      placeholder="Số CCCD"
                      value={co.id_card_number ?? ""}
                      onChange={(e) =>
                        setCoTenants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, id_card_number: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-9 rounded-lg border border-input px-2.5 font-mono text-xs"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-rose-600"
                      onClick={() => setCoTenants((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Bỏ</span>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {wizardStep === 3 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Ngày bắt đầu *</label>
                <input
                  type="date"
                  value={termsForm.start_date}
                  onChange={(e) => setTermsForm((p) => ({ ...p, start_date: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Ngày kết thúc *</label>
                <input
                  type="date"
                  value={termsForm.end_date}
                  onChange={(e) => setTermsForm((p) => ({ ...p, end_date: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Tiền thuê / tháng (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={termsForm.monthly_rent}
                  onChange={(e) =>
                    setTermsForm((p) => ({ ...p, monthly_rent: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Tiền đặt cọc (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={termsForm.deposit_amount}
                  onChange={(e) =>
                    setTermsForm((p) => ({ ...p, deposit_amount: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Đơn giá điện (VNĐ/kWh)</label>
                <input
                  type="number"
                  min={0}
                  value={termsForm.electricity_price}
                  onChange={(e) =>
                    setTermsForm((p) => ({ ...p, electricity_price: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Đơn giá nước (VNĐ/m³)</label>
                <input
                  type="number"
                  min={0}
                  value={termsForm.water_price}
                  onChange={(e) =>
                    setTermsForm((p) => ({ ...p, water_price: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Phí Wifi (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  value={termsForm.wifi}
                  onChange={(e) => setTermsForm((p) => ({ ...p, wifi: Number(e.target.value) }))}
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Phí gửi xe (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  value={termsForm.parking}
                  onChange={(e) => setTermsForm((p) => ({ ...p, parking: Number(e.target.value) }))}
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Phí rác + vệ sinh (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  value={termsForm.trash}
                  onChange={(e) => setTermsForm((p) => ({ ...p, trash: Number(e.target.value) }))}
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Ngày đóng tiền hàng tháng (1–28)</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={termsForm.payment_day}
                  onChange={(e) =>
                    setTermsForm((p) => ({ ...p, payment_day: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium">Ghi chú hợp đồng</label>
                <textarea
                  rows={2}
                  value={termsForm.notes}
                  onChange={(e) => setTermsForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full rounded-lg border border-input p-3 text-sm"
                />
              </div>
            </div>
          ) : null}

          {wizardStep === 4 ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs">
                <p className="font-semibold text-indigo-800">
                  Biên bản bàn giao tài sản tự động
                </p>
                <p className="mt-1 text-indigo-700">
                  Hệ thống sẽ chụp snapshot toàn bộ {roomAssetsPreview.length} tài sản đang gắn trong
                  phòng lưu vào hợp đồng và tự động chuyển trạng thái phòng sang Đang thuê (OCCUPIED).
                </p>
              </div>

              {roomAssetsPreview.length === 0 ? (
                <p className="rounded-lg border border-border p-4 text-xs text-muted-foreground">
                  Phòng này chưa có tài sản nào được gắn.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border">
                  {roomAssetsPreview.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-foreground">{asset.name}</p>
                        <p className="font-mono text-muted-foreground">
                          {asset.code} · {asset.category}
                        </p>
                      </div>
                      <StatusBadge status={asset.condition} showDot={false} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          <div className="flex items-center justify-between border-t border-border pt-4">
            <Button
              variant="outline"
              disabled={wizardStep === 1}
              onClick={() => setWizardStep((s) => Math.max(1, s - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Quay lại</span>
            </Button>

            {wizardStep < 4 ? (
              <Button
                disabled={wizardStep === 1 && !selectedRoomId}
                onClick={() => setWizardStep((s) => Math.min(4, s + 1))}
              >
                <span>Tiếp tục</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button disabled={creatingContract} onClick={() => void handleCreateContractSubmit()}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{creatingContract ? "Đang tạo..." : "Ký & Kích hoạt hợp đồng"}</span>
              </Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Print Vietnamese Contract Modal */}
      <Modal
        open={Boolean(printContract)}
        title={printContract ? `Hợp đồng thuê phòng ${printContract.contract_code}` : ""}
        size="xl"
        onClose={() => setPrintContract(null)}
        footer={
          <div className="no-print flex w-full justify-end gap-2">
            <Button variant="outline" onClick={() => setPrintContract(null)}>
              Đóng
            </Button>
            <Button onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>In hợp đồng & Biên bản</span>
            </Button>
          </div>
        }
      >
        {printContract ? (
          <article className="printable-area space-y-5 p-2 text-sm leading-relaxed text-slate-900">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold uppercase">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
              <p className="text-xs font-semibold underline underline-offset-4">
                Độc lập - Tự do - Hạnh phúc
              </p>
              <h3 className="pt-3 text-lg font-bold uppercase">
                HỢP ĐỒNG THUÊ PHÒNG TRỌ & BIÊN BẢN BÀN GIAO TÀI SẢN
              </h3>
              <p className="font-mono text-xs text-slate-600">
                Số hợp đồng: {printContract.contract_code}
              </p>
            </div>

            <div className="grid gap-3 rounded-lg border border-slate-300 p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="font-bold uppercase text-slate-700">Bên cho thuê (Bên A)</p>
                <p className="mt-1">Đại diện quản lý: {user?.full_name ?? "Ban quản lý SmartRent"}</p>
                <p>Cơ sở: {printContract.property_name}</p>
                <p>Phòng cho thuê: {printContract.room_number}</p>
              </div>
              <div>
                <p className="font-bold uppercase text-slate-700">Bên thuê phòng (Bên B)</p>
                <p className="mt-1">Họ và tên: {printContract.tenant_name}</p>
                <p>Số điện thoại: {printContract.tenant_phone ?? "—"}</p>
                <p>Số người ở ghép: {printContract.co_tenants_json.length}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-bold uppercase text-slate-800">Điều 1. Thời hạn & Chi phí thuê</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  Thời hạn thuê từ ngày <strong>{printContract.start_date}</strong> đến ngày{" "}
                  <strong>{printContract.end_date}</strong>.
                </li>
                <li>
                  Giá thuê phòng: <CurrencyDisplay amount={printContract.monthly_rent} /> /tháng;
                  Tiền đặt cọc: <CurrencyDisplay amount={printContract.deposit_amount} />. Thanh
                  toán định kỳ vào ngày <strong>{printContract.payment_day}</strong> hàng tháng.
                </li>
                <li>
                  Đơn giá điện: <CurrencyDisplay amount={printContract.electricity_price} /> /kWh;
                  Đơn giá nước: <CurrencyDisplay amount={printContract.water_price} /> /m³.
                </li>
                <li>
                  Phí dịch vụ cố định:{" "}
                  {Object.entries(printContract.service_fees_json).length === 0
                    ? "Không áp dụng"
                    : Object.entries(printContract.service_fees_json)
                        .map(([k, v]) => `${k}: ${Number(v).toLocaleString("vi-VN")}đ`)
                        .join(" · ")}
                </li>
              </ul>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-bold uppercase text-slate-800">
                Điều 2. Biên bản bàn giao tài sản kèm theo phòng
              </p>
              <table className="w-full border-collapse border border-slate-300 text-left">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2.5 py-1.5">Mã TS</th>
                    <th className="border border-slate-300 px-2.5 py-1.5">Tên thiết bị</th>
                    <th className="border border-slate-300 px-2.5 py-1.5">SL</th>
                    <th className="border border-slate-300 px-2.5 py-1.5">Tình trạng</th>
                  </tr>
                </thead>
                <tbody>
                  {printContract.handover_assets_json.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="border border-slate-300 px-2.5 py-2 text-center">
                        Không có tài sản bàn giao kèm theo.
                      </td>
                    </tr>
                  ) : (
                    printContract.handover_assets_json.map((a, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 px-2.5 py-1.5 font-mono">
                          {a.asset_code}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5">{a.name}</td>
                        <td className="border border-slate-300 px-2.5 py-1.5">{a.quantity}</td>
                        <td className="border border-slate-300 px-2.5 py-1.5">{a.condition}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
              <div>
                <p className="font-bold uppercase">Đại diện Bên A</p>
                <p className="italic text-slate-500">(Ký, ghi rõ họ tên)</p>
                <div className="h-16" />
              </div>
              <div>
                <p className="font-bold uppercase">Đại diện Bên B</p>
                <p className="italic text-slate-500">(Ký, ghi rõ họ tên)</p>
                <div className="h-16" />
              </div>
            </div>
          </article>
        ) : null}
      </Modal>

      {/* Renew Contract Modal */}
      <Modal
        open={Boolean(renewTarget)}
        title={renewTarget ? `Gia hạn hợp đồng ${renewTarget.contract_code}` : ""}
        onClose={() => setRenewTarget(null)}
      >
        <form onSubmit={handleConfirmRenew} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Ngày hết hạn mới *</label>
            <input
              type="date"
              required
              value={renewForm.new_end_date}
              onChange={(e) => setRenewForm((p) => ({ ...p, new_end_date: e.target.value }))}
              className="h-9 w-full rounded-lg border border-input px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Giá thuê mới (VNĐ/tháng)</label>
            <input
              type="number"
              min={0}
              step={50000}
              value={renewForm.new_monthly_rent}
              onChange={(e) =>
                setRenewForm((p) => ({ ...p, new_monthly_rent: Number(e.target.value) }))
              }
              className="h-9 w-full rounded-lg border border-input px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Ghi chú gia hạn</label>
            <textarea
              rows={2}
              value={renewForm.notes}
              onChange={(e) => setRenewForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full rounded-lg border border-input p-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setRenewTarget(null)} disabled={renewing}>
              Hủy
            </Button>
            <Button type="submit" disabled={renewing}>
              {renewing ? "Đang lưu..." : "Xác nhận gia hạn"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Terminate & Settlement Modal */}
      <Modal
        open={Boolean(terminateTarget)}
        title={terminateTarget ? `Thanh lý hợp đồng ${terminateTarget.contract_code}` : ""}
        description="Quyết toán tiền cọc, công nợ hóa đơn và đưa phòng về trạng thái trống (AVAILABLE)."
        size="lg"
        onClose={() => setTerminateTarget(null)}
      >
        {settlementResult ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              <p className="font-semibold">Đã thanh lý hợp đồng và hoàn tất quyết toán!</p>
            </div>
            <dl className="grid gap-2 rounded-xl border border-border p-4 text-xs">
              <div className="flex justify-between">
                <dt>Tiền đặt cọc ban đầu</dt>
                <dd><CurrencyDisplay amount={settlementResult.deposit_amount} /></dd>
              </div>
              <div className="flex justify-between">
                <dt>Trừ công nợ hóa đơn chưa trả</dt>
                <dd className="text-rose-600">- <CurrencyDisplay amount={settlementResult.unpaid_invoices_total} /></dd>
              </div>
              <div className="flex justify-between">
                <dt>Trừ khấu trừ hư hỏng tài sản</dt>
                <dd className="text-rose-600">- <CurrencyDisplay amount={settlementResult.damage_deduction} /></dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                <dt>
                  {Number(settlementResult.refund_amount) > 0
                    ? "Số tiền hoàn trả khách thuê"
                    : "Khách thuê cần thanh toán thêm"}
                </dt>
                <dd>
                  <CurrencyDisplay
                    amount={
                      Number(settlementResult.refund_amount) > 0
                        ? settlementResult.refund_amount
                        : settlementResult.tenant_owes_amount
                    }
                  />
                </dd>
              </div>
            </dl>
            <div className="flex justify-end">
              <Button onClick={() => setTerminateTarget(null)}>Hoàn tất</Button>
            </div>
          </div>
        ) : terminateTarget ? (
          <form onSubmit={handleConfirmTerminate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Ngày thanh lý</label>
                <input
                  type="date"
                  value={terminateForm.termination_date}
                  onChange={(e) =>
                    setTerminateForm((p) => ({ ...p, termination_date: e.target.value }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Khấu trừ hư hỏng tài sản (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={terminateForm.damage_deduction}
                  onChange={(e) =>
                    setTerminateForm((p) => ({ ...p, damage_deduction: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Khấu trừ khác (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={terminateForm.other_deduction}
                  onChange={(e) =>
                    setTerminateForm((p) => ({ ...p, other_deduction: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
            </div>

            {/* Live Settlement Calculator */}
            <div className="space-y-2 rounded-xl border border-border bg-slate-50/70 p-4 text-xs">
              <p className="font-semibold text-foreground">Bảng tính quyết toán dự kiến</p>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tiền cọc hợp đồng:</span>
                <CurrencyDisplay amount={terminateTarget.deposit_amount} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Công nợ hóa đơn chưa trả ({unpaidCodesEstimate.join(", ") || "0"}):
                </span>
                <span className="text-rose-700">
                  - <CurrencyDisplay amount={unpaidDebtEstimate} />
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Khấu trừ hư hỏng & khác:</span>
                <span className="text-rose-700">
                  -{" "}
                  <CurrencyDisplay
                    amount={
                      Number(terminateForm.damage_deduction || 0) +
                      Number(terminateForm.other_deduction || 0)
                    }
                  />
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                <span>
                  {estimatedSettlement >= 0
                    ? "Số tiền hoàn trả khách:"
                    : "Khách cần đóng thêm:"}
                </span>
                <CurrencyDisplay
                  amount={Math.abs(estimatedSettlement)}
                  className={estimatedSettlement >= 0 ? "text-emerald-700" : "text-rose-700"}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Ghi chú thanh lý</label>
              <textarea
                rows={2}
                value={terminateForm.notes}
                onChange={(e) => setTerminateForm((p) => ({ ...p, notes: e.target.value }))}
                className="w-full rounded-lg border border-input p-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button variant="outline" onClick={() => setTerminateTarget(null)} disabled={terminating}>
                Hủy
              </Button>
              <Button variant="destructive" type="submit" disabled={terminating}>
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>{terminating ? "Đang quyết toán..." : "Xác nhận thanh lý"}</span>
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
