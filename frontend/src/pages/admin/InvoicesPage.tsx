import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, FilePlus2, Printer, QrCode } from "lucide-react";

import {
  CurrencyDisplay,
  DataTable,
  type DataTableColumn,
  ImageLightboxModal,
  Modal,
  ProtectedImage,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { contractService } from "@/services/contractService";
import { invoiceService } from "@/services/invoiceService";
import { utilityService } from "@/services/utilityService";
import { useAuth } from "@/stores/authStore";
import type { ContractItem, InvoiceItem, InvoiceStatus } from "@/types/domain";

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function InvoicesPage() {
  const { properties, selectedPropertyId } = useAuth();
  const toast = useToast();

  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [filterMonth, setFilterMonth] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Generate Modal + Preview
  const [generateOpen, setGenerateOpen] = useState(false);
  const [genPropertyId, setGenPropertyId] = useState<string>(() =>
    selectedPropertyId ? String(selectedPropertyId) : "ALL",
  );
  const [genMonth, setGenMonth] = useState<string>(() => getCurrentMonth());
  const [genOtherFees, setGenOtherFees] = useState(0);
  const [genDiscount, setGenDiscount] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewSummary, setPreviewSummary] = useState<{
    eligibleCount: number;
    estimatedTotal: number;
    missingUtilityCount: number;
  }>({ eligibleCount: 0, estimatedTotal: 0, missingUtilityCount: 0 });
  const [generating, setGenerating] = useState(false);

  // Invoice Detail + Confirm Payment Modal
  const [detailInvoice, setDetailInvoice] = useState<InvoiceItem | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payNote, setPayNote] = useState("");
  const [confirmingPay, setConfirmingPay] = useState(false);

  const loadInvoices = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await invoiceService.listInvoices({
        property_id: selectedPropertyId ?? undefined,
        month: filterMonth || undefined,
        status: statusFilter !== "ALL" ? (statusFilter as InvoiceStatus) : undefined,
        search: search.trim() || undefined,
        page,
        page_size: pageSize,
      });
      setInvoices(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách hóa đơn", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [selectedPropertyId, filterMonth, statusFilter, search, page, toast]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const computeGeneratePreview = useCallback(async () => {
    if (!generateOpen) {
      return;
    }
    setPreviewLoading(true);
    try {
      const pid = genPropertyId !== "ALL" ? Number(genPropertyId) : undefined;
      const [activeRes, expiringRes, utilRes, existingInvRes] = await Promise.all([
        contractService.listContracts({ property_id: pid, status: "ACTIVE", page_size: 100 }),
        contractService.listContracts({
          property_id: pid,
          status: "EXPIRING_SOON",
          page_size: 100,
        }),
        utilityService.listUtilities({ property_id: pid, month: genMonth, page_size: 100 }),
        invoiceService.listInvoices({ property_id: pid, month: genMonth, page_size: 100 }),
      ]);

      const allContracts: ContractItem[] = [...activeRes.items, ...expiringRes.items];
      const existingContractIds = new Set(existingInvRes.items.map((i) => i.contract_id));
      const readingByRoom = new Map(utilRes.items.map((u) => [u.room_id, u]));

      const pendingContracts = allContracts.filter((c) => !existingContractIds.has(c.id));
      let estTotal = 0;
      let missingUtil = 0;

      for (const c of pendingContracts) {
        const rd = readingByRoom.get(c.room_id);
        const rent = Number(c.monthly_rent || 0);
        const services = Object.values(c.service_fees_json || {}).reduce(
          (sum, val) => sum + Number(val || 0),
          0,
        );
        let utilCost = 0;
        if (rd) {
          utilCost =
            rd.elec_used * Number(c.electricity_price || 0) +
            rd.water_used * Number(c.water_price || 0);
        } else {
          missingUtil += 1;
        }
        estTotal += Math.max(0, rent + utilCost + services + genOtherFees - genDiscount);
      }

      setPreviewSummary({
        eligibleCount: pendingContracts.length,
        estimatedTotal: estTotal,
        missingUtilityCount: missingUtil,
      });
    } catch {
      setPreviewSummary({ eligibleCount: 0, estimatedTotal: 0, missingUtilityCount: 0 });
    } finally {
      setPreviewLoading(false);
    }
  }, [generateOpen, genPropertyId, genMonth, genOtherFees, genDiscount]);

  useEffect(() => {
    void computeGeneratePreview();
  }, [computeGeneratePreview]);

  const handleGenerateInvoices = async () => {
    setGenerating(true);
    try {
      const result = await invoiceService.generateInvoices({
        month: genMonth,
        property_id: genPropertyId !== "ALL" ? Number(genPropertyId) : null,
        other_fees: Number(genOtherFees) || 0,
        discount: Number(genDiscount) || 0,
        skip_existing: true,
      });
      toast.success(
        `Đã phát hành ${result.generated_count} hóa đơn kỳ ${result.month}`,
        result.warnings.length > 0 ? result.warnings[0] : undefined,
      );
      setGenerateOpen(false);
      await loadInvoices();
    } catch (err: unknown) {
      toast.error("Phát hành hóa đơn thất bại", extractApiErrorMessage(err));
    } finally {
      setGenerating(false);
    }
  };

  const openDetailModal = (inv: InvoiceItem) => {
    setDetailInvoice(inv);
    setPayAmount(Number(inv.remaining_amount || 0));
    setPayNote("");
  };

  const handleConfirmPayment = async (amountOverride?: number) => {
    if (!detailInvoice) {
      return;
    }
    const finalAmount = amountOverride ?? Number(payAmount);
    if (!finalAmount || finalAmount <= 0) {
      toast.warning("Số tiền xác nhận phải lớn hơn 0");
      return;
    }
    setConfirmingPay(true);
    try {
      const updated = await invoiceService.confirmPayment(detailInvoice.id, {
        amount: finalAmount,
        payment_note: payNote.trim() || "Quản lý xác nhận đã nhận tiền",
      });
      toast.success(
        updated.status === "PAID"
          ? `Hóa đơn ${updated.invoice_code} đã thanh toán đủ`
          : `Đã ghi nhận thanh toán một phần cho ${updated.invoice_code}`,
      );
      setDetailInvoice(updated);
      setPayAmount(Number(updated.remaining_amount || 0));
      await loadInvoices();
    } catch (err: unknown) {
      toast.error("Xác nhận thanh toán thất bại", extractApiErrorMessage(err));
    } finally {
      setConfirmingPay(false);
    }
  };

  const statusTabs = useMemo(
    () => [
      { value: "ALL", label: "Tất cả" },
      { value: "UNPAID", label: "Chưa đóng" },
      { value: "PENDING_CONFIRM", label: "Chờ duyệt biên lai" },
      { value: "OVERDUE", label: "Quá hạn" },
      { value: "PARTIAL", label: "Trả một phần" },
      { value: "PAID", label: "Đã thanh toán" },
    ],
    [],
  );

  const columns: DataTableColumn<InvoiceItem>[] = [
    {
      key: "code",
      header: "Mã hóa đơn",
      render: (inv) => (
        <div>
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            {inv.invoice_code}
          </code>
          <p className="mt-0.5 text-xs text-muted-foreground">Kỳ {inv.month}</p>
        </div>
      ),
    },
    {
      key: "room_tenant",
      header: "Phòng & Khách thuê",
      render: (inv) => (
        <div>
          <p className="font-semibold text-foreground">
            {inv.room_number} — {inv.tenant_name}
          </p>
          <p className="text-xs text-muted-foreground">{inv.property_name}</p>
        </div>
      ),
    },
    {
      key: "total",
      header: "Tổng tiền",
      align: "right",
      render: (inv) => <CurrencyDisplay amount={inv.total_amount} />,
    },
    {
      key: "remaining",
      header: "Còn phải thu",
      align: "right",
      render: (inv) => (
        <CurrencyDisplay
          amount={inv.remaining_amount}
          className={Number(inv.remaining_amount) > 0 ? "text-rose-700" : "text-emerald-700"}
        />
      ),
    },
    {
      key: "due_date",
      header: "Hạn đóng",
      render: (inv) => <span className="text-xs text-muted-foreground">{inv.due_date}</span>,
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (inv) => <StatusBadge status={inv.status} />,
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (inv) => (
        <Button variant="outline" size="sm" onClick={() => openDetailModal(inv)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{inv.status === "PENDING_CONFIRM" ? "Duyệt thu" : "Chi tiết"}</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Hóa đơn & Thu tiền</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Phát hành hóa đơn hàng loạt kèm mã VietQR, đối soát biên lai và xác nhận thanh toán.
          </p>
        </div>

        <Button
          onClick={() => {
            setGenPropertyId(selectedPropertyId ? String(selectedPropertyId) : "ALL");
            setGenerateOpen(true);
          }}
        >
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          <span>Phát hành hóa đơn tháng</span>
        </Button>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {statusTabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => {
              setStatusFilter(tab.value);
              setPage(1);
            }}
            className={
              statusFilter === tab.value
                ? "rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                : "rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        data={invoices}
        rowKey={(inv) => inv.id}
        isLoading={isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm mã hóa đơn, số phòng, tên khách..."
        filters={
          <div className="flex items-center gap-2">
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
          </div>
        }
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        totalPages={Math.ceil(totalItems / pageSize)}
        onPageChange={setPage}
        emptyTitle="Chưa có hóa đơn phù hợp"
        emptyDescription="Nhấn 'Phát hành hóa đơn tháng' để tạo hóa đơn tự động cho các phòng đang thuê."
      />

      {/* Generate Monthly Invoices Preview Modal */}
      <Modal
        open={generateOpen}
        title="Phát hành hóa đơn hàng loạt theo tháng"
        description="Hệ thống tự động tổng hợp tiền phòng, điện-nước đã chốt, phí dịch vụ và tạo mã VietQR."
        onClose={() => setGenerateOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setGenerateOpen(false)} disabled={generating}>
              Hủy
            </Button>
            <Button
              onClick={() => void handleGenerateInvoices()}
              disabled={generating || previewSummary.eligibleCount === 0}
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {generating
                  ? "Đang phát hành..."
                  : `Xác nhận phát hành (${previewSummary.eligibleCount} phòng)`}
              </span>
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Khu trọ</label>
              <select
                value={genPropertyId}
                onChange={(e) => setGenPropertyId(e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="ALL">Tất cả khu trọ được phân quyền</option>
                {properties.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Kỳ hóa đơn (Tháng)</label>
              <input
                type="month"
                value={genMonth}
                onChange={(e) => setGenMonth(e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Phụ thu chung (VNĐ)</label>
              <input
                type="number"
                min={0}
                value={genOtherFees}
                onChange={(e) => setGenOtherFees(Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Giảm trừ chung (VNĐ)</label>
              <input
                type="number"
                min={0}
                value={genDiscount}
                onChange={(e) => setGenDiscount(Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs space-y-2">
            <p className="font-semibold text-indigo-900">Xem trước phát hành</p>
            {previewLoading ? (
              <p className="text-indigo-700">Đang tính toán số lượng phòng hợp lệ...</p>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-indigo-800">Số phòng sẽ phát hành hóa đơn mới:</span>
                  <strong className="text-indigo-950">{previewSummary.eligibleCount} phòng</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-indigo-800">Tổng tiền dự kiến thu:</span>
                  <strong className="text-sm text-indigo-950">
                    <CurrencyDisplay amount={previewSummary.estimatedTotal} />
                  </strong>
                </div>
                {previewSummary.missingUtilityCount > 0 ? (
                  <p className="text-amber-700">
                    Lưu ý: Có {previewSummary.missingUtilityCount} phòng chưa chốt điện-nước tháng{" "}
                    {genMonth} (sẽ tạm tính tiền điện-nước = 0 ₫ nếu phát hành ngay).
                  </p>
                ) : null}
              </>
            )}
          </div>
        </div>
      </Modal>

      {/* Invoice Detail, VietQR & Confirm Payment Modal */}
      <Modal
        open={Boolean(detailInvoice)}
        title={detailInvoice ? `Chi tiết hóa đơn ${detailInvoice.invoice_code}` : ""}
        size="xl"
        onClose={() => setDetailInvoice(null)}
        footer={
          <div className="no-print flex w-full justify-end gap-2">
            <Button variant="outline" onClick={() => setDetailInvoice(null)}>
              Đóng
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>In hóa đơn / Phiếu thu</span>
            </Button>
          </div>
        }
      >
        {detailInvoice ? (
          <div className="space-y-6">
            <div className="printable-area grid gap-6 lg:grid-cols-12">
              {/* Itemized Breakdown */}
              <div className="space-y-4 lg:col-span-7">
                <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      PHIẾU BÁO TIỀN PHÒNG THÁNG {detailInvoice.month}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {detailInvoice.property_name} — Phòng {detailInvoice.room_number} · Khách:{" "}
                      {detailInvoice.tenant_name}
                    </p>
                  </div>
                  <StatusBadge status={detailInvoice.status} />
                </div>

                <dl className="divide-y divide-border rounded-xl border border-border text-xs">
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Tiền thuê phòng</dt>
                    <dd><CurrencyDisplay amount={detailInvoice.rent_amount} /></dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Tiền điện</dt>
                    <dd><CurrencyDisplay amount={detailInvoice.elec_amount} /></dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Tiền nước</dt>
                    <dd><CurrencyDisplay amount={detailInvoice.water_amount} /></dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Phí dịch vụ cố định</dt>
                    <dd><CurrencyDisplay amount={detailInvoice.service_amount} /></dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Phụ thu khác</dt>
                    <dd><CurrencyDisplay amount={detailInvoice.other_fees} /></dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Giảm trừ</dt>
                    <dd>- <CurrencyDisplay amount={detailInvoice.discount} /></dd>
                  </div>
                  <div className="flex justify-between bg-slate-50 px-4 py-3 text-sm font-bold">
                    <dt>Tổng cộng</dt>
                    <dd className="text-indigo-700">
                      <CurrencyDisplay amount={detailInvoice.total_amount} />
                    </dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <dt className="text-muted-foreground">Đã thanh toán</dt>
                    <dd className="text-emerald-700">
                      <CurrencyDisplay amount={detailInvoice.paid_amount} />
                    </dd>
                  </div>
                  <div className="flex justify-between px-4 py-2.5 font-semibold">
                    <dt>Còn phải thu</dt>
                    <dd className="text-rose-700">
                      <CurrencyDisplay amount={detailInvoice.remaining_amount} />
                    </dd>
                  </div>
                </dl>
              </div>

              {/* VietQR & Proof */}
              <div className="space-y-4 lg:col-span-5">
                <div className="rounded-xl border border-border bg-slate-50/70 p-4 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-foreground">
                    <QrCode className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    <span>Mã chuyển khoản VietQR</span>
                  </div>
                  {detailInvoice.qr_url ? (
                    <img
                      src={detailInvoice.qr_url}
                      alt={`VietQR ${detailInvoice.invoice_code}`}
                      className="mx-auto mt-3 max-h-56 rounded-lg border border-border bg-white p-1.5 object-contain"
                    />
                  ) : (
                    <p className="mt-3 text-xs text-muted-foreground">
                      Khu trọ chưa cấu hình tài khoản ngân hàng VietQR.
                    </p>
                  )}
                </div>

                {detailInvoice.payment_proof_url ? (
                  <div className="no-print space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
                    <p className="text-xs font-semibold text-indigo-900">
                      Ảnh biên lai khách thuê đã nộp
                    </p>
                    <button
                      type="button"
                      onClick={() => setLightboxImageUrl(detailInvoice.payment_proof_url)}
                      className="group relative block w-full overflow-hidden rounded-lg border border-border bg-white transition-opacity hover:opacity-95"
                      title="Bấm để phóng to ảnh biên lai"
                    >
                      <ProtectedImage
                        src={detailInvoice.payment_proof_url}
                        alt="Biên lai thanh toán"
                        className="max-h-40 w-full object-contain"
                      />
                      <span className="mt-1 block pb-1 text-[11px] font-medium text-indigo-700 group-hover:underline">
                        Bấm vào ảnh để phóng to
                      </span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Confirm Payment Action Panel */}
            {detailInvoice.status !== "PAID" ? (
              <div className="no-print space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                <p className="text-xs font-semibold text-emerald-900">
                  Xác nhận thu tiền / Duyệt thanh toán
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-700">
                      Số tiền thực nhận (VNĐ)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={Number(detailInvoice.remaining_amount)}
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value))}
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-medium text-slate-700">
                      Ghi chú giao dịch
                    </label>
                    <input
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Đã nhận chuyển khoản VietQR / tiền mặt"
                      className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={confirmingPay}
                    onClick={() => void handleConfirmPayment()}
                  >
                    Ghi nhận số tiền đã nhập
                  </Button>
                  <Button
                    size="sm"
                    disabled={confirmingPay}
                    onClick={() =>
                      void handleConfirmPayment(Number(detailInvoice.remaining_amount))
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {confirmingPay ? "Đang duyệt..." : "Xác nhận đã nhận đủ tiền"}
                    </span>
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ImageLightboxModal
        open={lightboxImageUrl !== null}
        imageUrl={lightboxImageUrl}
        title="Ảnh biên lai thanh toán"
        onClose={() => setLightboxImageUrl(null)}
      />
    </div>
  );
}
