import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Droplets,
  ImagePlus,
  QrCode,
  Receipt,
  RefreshCw,
  Upload,
  Zap,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  CurrencyDisplay,
  Modal,
  PageSkeleton,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiErrorMessage, resolveMediaUrl } from "@/services/api";
import { tenantPortalService } from "@/services/tenantPortalService";
import { uploadService } from "@/services/uploadService";
import type {
  InvoiceStatus,
  TenantInvoiceItem,
  TenantOverview,
  TenantUtilityHistoryPoint,
} from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateVN, formatMonthVN } from "@/utils/formatters";

type InvoiceFilterKey = "ALL" | "DUE" | "PENDING_CONFIRM" | "PAID";

const FILTER_TABS: { key: InvoiceFilterKey; label: string }[] = [
  { key: "ALL", label: "Tất cả" },
  { key: "DUE", label: "Cần thanh toán" },
  { key: "PENDING_CONFIRM", label: "Chờ xác nhận" },
  { key: "PAID", label: "Đã thanh toán" },
];

function isDueStatus(status: InvoiceStatus): boolean {
  return status === "UNPAID" || status === "PARTIAL" || status === "OVERDUE";
}

export function TenantInvoicesPage() {
  const toast = useToast();

  const [invoices, setInvoices] = useState<TenantInvoiceItem[]>([]);
  const [utilityHistory, setUtilityHistory] = useState<TenantUtilityHistoryPoint[]>([]);
  const [overview, setOverview] = useState<TenantOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filterKey, setFilterKey] = useState<InvoiceFilterKey>("ALL");

  // Modal state
  const [selectedInvoice, setSelectedInvoice] = useState<TenantInvoiceItem | null>(null);
  const [proofUrl, setProofUrl] = useState<string>("");
  const [paymentNote, setPaymentNote] = useState<string>("");
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [invData, ovData] = await Promise.all([
        tenantPortalService.listMyInvoices({ page: 1, page_size: 36 }),
        tenantPortalService.getOverview(),
      ]);
      setInvoices(invData.items);
      setUtilityHistory(invData.utility_history_6_months);
      setOverview(ovData);
    } catch (err: unknown) {
      toast.error("Không thể tải hóa đơn", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredInvoices = useMemo(() => {
    if (filterKey === "ALL") return invoices;
    if (filterKey === "DUE") {
      return invoices.filter((inv) => isDueStatus(inv.status));
    }
    return invoices.filter((inv) => inv.status === filterKey);
  }, [invoices, filterKey]);

  const chartData = useMemo(
    () =>
      utilityHistory.map((pt) => ({
        ...pt,
        monthLabel: formatMonthVN(pt.month),
      })),
    [utilityHistory],
  );

  const openInvoiceModal = (invoice: TenantInvoiceItem) => {
    setSelectedInvoice(invoice);
    setProofUrl(invoice.payment_proof_url ?? "");
    setPaymentNote("");
    setCopiedKey(null);
  };

  const handleCopy = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`Đã sao chép ${label}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      toast.error("Không thể sao chép tự động", "Vui lòng chọn và sao chép thủ công.");
    }
  };

  const handleDownloadQr = async (qrUrl: string, invoiceCode: string) => {
    try {
      const response = await fetch(qrUrl);
      if (!response.ok) {
        throw new Error("Fetch QR failed");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `VietQR-${invoiceCode}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      toast.success("Đã tải ảnh mã VietQR");
    } catch {
      window.open(qrUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handleUploadProof = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploadingProof(true);
    try {
      const result = await uploadService.uploadImage(file, "payments");
      setProofUrl(result.url);
      toast.success("Tải lên ảnh biên lai thành công");
    } catch (err: unknown) {
      toast.error("Tải ảnh thất bại", extractApiErrorMessage(err));
    } finally {
      setIsUploadingProof(false);
      event.target.value = "";
    }
  };

  const handleSubmitPayment = async () => {
    if (!selectedInvoice) return;
    if (!proofUrl) {
      toast.warning("Thiếu ảnh biên lai", "Vui lòng tải lên ảnh chụp màn hình chuyển khoản trước.");
      return;
    }

    setIsSubmittingPayment(true);
    try {
      const updated = await tenantPortalService.submitPayment(selectedInvoice.id, {
        payment_proof_url: proofUrl,
        note: paymentNote.trim() ? paymentNote.trim() : null,
      });
      setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
      setSelectedInvoice(updated);
      toast.success(
        "Đã gửi xác nhận thanh toán",
        "Chủ trọ sẽ kiểm tra biên lai và xác nhận trong thời gian sớm nhất.",
      );
    } catch (err: unknown) {
      toast.error("Gửi xác nhận thất bại", extractApiErrorMessage(err));
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  if (isLoading && invoices.length === 0) {
    return <PageSkeleton />;
  }

  const propertyBank = overview?.property;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Hóa đơn & Đóng tiền phòng
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Xem chi tiết tiền phòng, chỉ số điện nước hàng tháng, quét mã VietQR và gửi biên lai.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadData()}
          disabled={isLoading}
        >
          <RefreshCw
            className={isLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
            aria-hidden="true"
          />
          <span>Làm mới</span>
        </Button>
      </div>

      {/* 6-month Utility Consumption Line Chart */}
      <Card className="shadow-xs">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Biểu đồ tiêu thụ Điện — Nước (6 tháng gần nhất)</CardTitle>
              <CardDescription>
                Theo dõi lượng điện (kWh) và nước (m³) phòng bạn đã sử dụng qua từng tháng.
              </CardDescription>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span>Điện (kWh)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Droplets className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                <span>Nước (m³)</span>
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
              Chưa có dữ liệu chốt chỉ số điện nước trong 6 tháng gần đây.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: "#64748b" }}
                    axisLine={{ stroke: "#e2e8f0" }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      name === "Điện (kWh)" ? `${value} kWh` : `${value} m³`,
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: "0.75rem",
                      borderColor: "#e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                  <Line
                    type="monotone"
                    dataKey="elec_used"
                    name="Điện (kWh)"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#f59e0b" }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="water_used"
                    name="Nước (m³)"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#4f46e5" }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_TABS.map((tab) => {
          const isActive = filterKey === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterKey(tab.key)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                isActive
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-border bg-card text-slate-600 hover:bg-slate-50",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Invoices List */}
      {filteredInvoices.length === 0 ? (
        <Card className="shadow-xs">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Receipt className="h-9 w-9 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">Không có hóa đơn phù hợp</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Các hóa đơn hàng tháng của phòng bạn sẽ hiển thị tại đây ngay khi được phát hành.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filteredInvoices.map((inv) => {
            const remaining = Number(inv.remaining_amount);
            const canPay = inv.status !== "PAID" && remaining > 0;
            return (
              <Card
                key={inv.id}
                className={cn(
                  "shadow-xs transition-colors",
                  inv.status === "OVERDUE" && "border-rose-200 bg-rose-50/20",
                  inv.status === "PENDING_CONFIRM" && "border-indigo-200 bg-indigo-50/20",
                )}
              >
                <CardContent className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-foreground">
                        Hóa đơn tháng {formatMonthVN(inv.month)}
                      </span>
                      <StatusBadge status={inv.status} />
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                        {inv.invoice_code}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        Hạn đóng:{" "}
                        <strong className="text-foreground">{formatDateVN(inv.due_date)}</strong>
                      </span>
                      {inv.utility_reading ? (
                        <span className="tabular-nums">
                          Điện: <strong>{inv.utility_reading.elec_used} kWh</strong> • Nước:{" "}
                          <strong>{inv.utility_reading.water_used} m³</strong>
                        </span>
                      ) : null}
                      {Number(inv.paid_amount) > 0 && inv.status !== "PAID" ? (
                        <span>
                          Đã trả:{" "}
                          <strong className="text-emerald-700">
                            <CurrencyDisplay amount={inv.paid_amount} />
                          </strong>
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-3 sm:justify-end sm:border-t-0 sm:pt-0">
                    <div className="text-left sm:text-right">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        {inv.status === "PAID" ? "Tổng đã thanh toán" : "Số tiền cần đóng"}
                      </p>
                      <p
                        className={cn(
                          "text-lg font-bold",
                          inv.status === "PAID" ? "text-emerald-700" : "text-rose-700",
                        )}
                      >
                        <CurrencyDisplay
                          amount={inv.status === "PAID" ? inv.total_amount : inv.remaining_amount}
                        />
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant={canPay ? "default" : "outline"}
                      onClick={() => openInvoiceModal(inv)}
                    >
                      {canPay ? (
                        <>
                          <QrCode className="h-4 w-4" aria-hidden="true" />
                          <span>Đóng tiền</span>
                        </>
                      ) : (
                        <span>Xem chi tiết</span>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Invoice Detail + VietQR + Receipt Upload Modal */}
      <Modal
        open={selectedInvoice !== null}
        onClose={() => setSelectedInvoice(null)}
        size="xl"
        title={
          selectedInvoice
            ? `Chi tiết hóa đơn ${selectedInvoice.invoice_code} (${formatMonthVN(selectedInvoice.month)})`
            : ""
        }
        description={
          selectedInvoice
            ? `${selectedInvoice.property_name ?? ""} — Phòng ${selectedInvoice.room_number ?? ""}`
            : undefined
        }
      >
        {selectedInvoice ? (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Itemized Breakdown */}
            <div className="space-y-4 lg:col-span-6">
              <div className="flex items-center justify-between rounded-xl border border-border bg-slate-50/80 px-4 py-3">
                <div>
                  <p className="text-xs text-muted-foreground">Trạng thái hóa đơn</p>
                  <div className="mt-1">
                    <StatusBadge status={selectedInvoice.status} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Hạn thanh toán</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {formatDateVN(selectedInvoice.due_date)}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Khoản mục</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="px-4 py-2.5 text-foreground">Tiền thuê phòng</td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        <CurrencyDisplay amount={selectedInvoice.rent_amount} />
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5">
                        <p className="text-foreground">Tiền điện</p>
                        {selectedInvoice.utility_reading ? (
                          <p className="text-xs tabular-nums text-muted-foreground">
                            Chỉ số: {selectedInvoice.utility_reading.elec_old} →{" "}
                            {selectedInvoice.utility_reading.elec_new} (
                            {selectedInvoice.utility_reading.elec_used} kWh)
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        <CurrencyDisplay amount={selectedInvoice.elec_amount} />
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5">
                        <p className="text-foreground">Tiền nước</p>
                        {selectedInvoice.utility_reading ? (
                          <p className="text-xs tabular-nums text-muted-foreground">
                            Chỉ số: {selectedInvoice.utility_reading.water_old} →{" "}
                            {selectedInvoice.utility_reading.water_new} (
                            {selectedInvoice.utility_reading.water_used} m³)
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        <CurrencyDisplay amount={selectedInvoice.water_amount} />
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-foreground">
                        Phí dịch vụ (Wifi, rác, gửi xe...)
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        <CurrencyDisplay amount={selectedInvoice.service_amount} />
                      </td>
                    </tr>
                    {Number(selectedInvoice.other_fees) > 0 ? (
                      <tr>
                        <td className="px-4 py-2.5 text-foreground">Phụ phí khác</td>
                        <td className="px-4 py-2.5 text-right font-medium">
                          <CurrencyDisplay amount={selectedInvoice.other_fees} />
                        </td>
                      </tr>
                    ) : null}
                    {Number(selectedInvoice.discount) > 0 ? (
                      <tr>
                        <td className="px-4 py-2.5 text-emerald-700">Giảm giá / Khấu trừ</td>
                        <td className="px-4 py-2.5 text-right font-medium text-emerald-700">
                          -<CurrencyDisplay amount={selectedInvoice.discount} />
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                  <tfoot className="border-t-2 border-border bg-slate-50/70">
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-foreground">Tổng cộng</td>
                      <td className="px-4 py-2.5 text-right font-bold text-foreground">
                        <CurrencyDisplay amount={selectedInvoice.total_amount} />
                      </td>
                    </tr>
                    {Number(selectedInvoice.paid_amount) > 0 ? (
                      <tr>
                        <td className="px-4 py-2 text-xs text-muted-foreground">Đã thanh toán</td>
                        <td className="px-4 py-2 text-right text-xs font-semibold text-emerald-700">
                          <CurrencyDisplay amount={selectedInvoice.paid_amount} />
                        </td>
                      </tr>
                    ) : null}
                    <tr>
                      <td className="px-4 py-3 font-bold text-rose-700">Số tiền còn lại</td>
                      <td className="px-4 py-3 text-right text-base font-bold text-rose-700">
                        <CurrencyDisplay amount={selectedInvoice.remaining_amount} />
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {selectedInvoice.utility_reading?.meter_image_url ? (
                <div className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">
                    Ảnh công tơ chốt chỉ số
                  </p>
                  <img
                    src={resolveMediaUrl(selectedInvoice.utility_reading.meter_image_url)}
                    alt="Ảnh chỉ số công tơ"
                    className="max-h-40 rounded-lg border border-border object-cover"
                  />
                </div>
              ) : null}
            </div>

            {/* Right: VietQR + Upload Payment Proof */}
            <div className="space-y-4 lg:col-span-6">
              {selectedInvoice.status === "PAID" ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                  <CheckCircle2
                    className="mx-auto h-10 w-10 text-emerald-600"
                    aria-hidden="true"
                  />
                  <p className="mt-2 text-base font-bold text-emerald-900">
                    Hóa đơn đã được thanh toán hoàn tất
                  </p>
                  {selectedInvoice.paid_at ? (
                    <p className="mt-1 text-xs text-emerald-700">
                      Ngày xác nhận: {formatDateVN(selectedInvoice.paid_at)}
                    </p>
                  ) : null}
                  {selectedInvoice.payment_proof_url ? (
                    <div className="mt-4">
                      <p className="mb-2 text-xs font-medium text-emerald-800">
                        Biên lai đã tải lên
                      </p>
                      <img
                        src={resolveMediaUrl(selectedInvoice.payment_proof_url)}
                        alt="Biên lai thanh toán"
                        className="mx-auto max-h-52 rounded-lg border border-emerald-200 object-contain"
                      />
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
                  {/* VietQR Card */}
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <QrCode className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                        <h3 className="text-sm font-bold text-indigo-950">
                          Chuyển khoản nhanh VietQR
                        </h3>
                      </div>
                      {selectedInvoice.qr_url ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void handleDownloadQr(
                              selectedInvoice.qr_url!,
                              selectedInvoice.invoice_code,
                            )
                          }
                          className="h-7 bg-white px-2.5 text-xs"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Tải mã QR</span>
                        </Button>
                      ) : null}
                    </div>

                    {selectedInvoice.qr_url ? (
                      <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row">
                        <img
                          src={selectedInvoice.qr_url}
                          alt={`Mã VietQR hóa đơn ${selectedInvoice.invoice_code}`}
                          className="h-44 w-44 shrink-0 rounded-xl border border-indigo-200 bg-white p-1.5 object-contain shadow-xs"
                        />
                        <div className="w-full space-y-2 text-xs">
                          <div>
                            <p className="text-muted-foreground">Ngân hàng</p>
                            <p className="font-semibold text-foreground">
                              {propertyBank?.bank_name ?? "Chưa cập nhật"}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Chủ tài khoản</p>
                            <p className="font-semibold text-foreground">
                              {propertyBank?.bank_account_name ?? "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Số tài khoản</p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                                {propertyBank?.bank_account_no ?? "—"}
                              </code>
                              {propertyBank?.bank_account_no ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(
                                      "stk",
                                      propertyBank.bank_account_no!,
                                      "số tài khoản",
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-border bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
                                >
                                  {copiedKey === "stk" ? (
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>Sao chép</span>
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Nội dung chuyển khoản</p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                                {selectedInvoice.invoice_code}
                              </code>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    "memo",
                                    selectedInvoice.invoice_code,
                                    "nội dung chuyển khoản",
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded border border-border bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
                              >
                                {copiedKey === "memo" ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>Sao chép</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Khu trọ chưa cấu hình tài khoản ngân hàng nhận VietQR. Vui lòng liên hệ chủ
                        trọ để thanh toán trực tiếp.
                      </p>
                    )}
                  </div>

                  {/* Upload Payment Proof & Submit */}
                  <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-foreground">
                        Xác nhận đã chuyển khoản
                      </h3>
                      {selectedInvoice.status === "PENDING_CONFIRM" ? (
                        <StatusBadge status="PENDING_CONFIRM" label="Đã gửi — chờ chủ trọ duyệt" />
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Ảnh biên lai chuyển khoản
                      </label>
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/30">
                        <Upload className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                        <span className="mt-1.5 text-xs font-semibold text-slate-700">
                          {isUploadingProof
                            ? "Đang tải ảnh lên..."
                            : "Chọn ảnh chụp màn hình giao dịch (JPG/PNG/WEBP, tối đa 5MB)"}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleUploadProof(e)}
                          disabled={isUploadingProof}
                          className="sr-only"
                        />
                      </label>

                      {proofUrl ? (
                        <div className="flex items-center gap-3 rounded-lg border border-border bg-slate-50 p-2.5">
                          <img
                            src={resolveMediaUrl(proofUrl)}
                            alt="Xem trước biên lai"
                            className="h-16 w-16 rounded-md border border-border object-cover"
                          />
                          <div className="min-w-0 flex-1 text-xs">
                            <p className="font-semibold text-emerald-700">
                              Đã đính kèm ảnh biên lai
                            </p>
                            <p className="truncate text-muted-foreground">{proofUrl}</p>
                          </div>
                        </div>
                      ) : (
                        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Tải ảnh biên lai để chủ trọ đối soát nhanh chóng.</span>
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="payment-note"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Ghi chú cho chủ trọ (tùy chọn)
                      </label>
                      <input
                        id="payment-note"
                        type="text"
                        value={paymentNote}
                        onChange={(e) => setPaymentNote(e.target.value)}
                        placeholder="Ví dụ: Em đã chuyển đủ tiền phòng tháng này qua Vietcombank"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <Button
                      type="button"
                      className="w-full bg-indigo-600 text-white hover:bg-indigo-700"
                      onClick={() => void handleSubmitPayment()}
                      disabled={!proofUrl || isUploadingProof || isSubmittingPayment}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isSubmittingPayment
                          ? "Đang gửi xác nhận..."
                          : selectedInvoice.status === "PENDING_CONFIRM"
                            ? "Cập nhật lại biên lai chuyển khoản"
                            : "Tôi đã chuyển khoản"}
                      </span>
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
