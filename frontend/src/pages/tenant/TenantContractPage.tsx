import { useCallback, useEffect, useState } from "react";
import { FileText, Package, Printer, RefreshCw, Users } from "lucide-react";
import { useLocation } from "react-router-dom";

import {
  CurrencyDisplay,
  PageSkeleton,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { tenantPortalService } from "@/services/tenantPortalService";
import type { ContractItem, TenantOverview } from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateVN } from "@/utils/formatters";

export function TenantContractPage() {
  const toast = useToast();
  const location = useLocation();

  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [selectedContractId, setSelectedContractId] = useState<number | null>(null);
  const [overview, setOverview] = useState<TenantOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [contractData, ovData] = await Promise.all([
        tenantPortalService.listMyContracts({ page: 1, page_size: 20 }),
        tenantPortalService.getOverview(),
      ]);
      setContracts(contractData.items);
      setOverview(ovData);
      if (contractData.items.length > 0) {
        setSelectedContractId((prev) =>
          prev && contractData.items.some((c) => c.id === prev) ? prev : contractData.items[0].id,
        );
      }
    } catch (err: unknown) {
      toast.error("Không thể tải hợp đồng", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isLoading && location.hash === "#assets") {
      const el = document.getElementById("assets");
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, [isLoading, location.hash]);

  if (isLoading && contracts.length === 0) {
    return <PageSkeleton />;
  }

  const activeContract =
    contracts.find((c) => c.id === selectedContractId) ?? contracts[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Hợp đồng & Tài sản bàn giao
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Xem đầy đủ điều khoản hợp đồng thuê phòng, người ở ghép và biên bản tài sản bàn giao.
          </p>
        </div>

        <div className="flex items-center gap-2">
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
          {activeContract ? (
            <Button
              size="sm"
              onClick={() => window.print()}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>In / Lưu PDF hợp đồng</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Contract selector if multiple */}
      {contracts.length > 1 ? (
        <div className="no-print flex flex-wrap gap-2">
          {contracts.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedContractId(c.id)}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                c.id === activeContract?.id
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                  : "border-border bg-card text-slate-700 hover:bg-slate-50",
              )}
            >
              <span>{c.contract_code}</span>
              <StatusBadge status={c.status} />
            </button>
          ))}
        </div>
      ) : null}

      {!activeContract ? (
        <Card className="shadow-xs">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <FileText className="h-9 w-9 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">
              Chưa có hợp đồng thuê phòng
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Thông tin hợp đồng của bạn sẽ xuất hiện tại đây sau khi chủ trọ khởi tạo hợp đồng.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="printable-area space-y-6">
          {/* Formal Printable Contract Document */}
          <Card className="shadow-xs print:border-0 print:shadow-none">
            <CardContent className="space-y-6 p-6 sm:p-8">
              <div className="border-b border-border pb-4 text-center">
                <p className="text-xs font-semibold uppercase tracking-widest text-slate-600">
                  Cộng hòa Xã hội Chủ nghĩa Việt Nam
                </p>
                <p className="text-xs font-medium text-slate-600">
                  Độc lập - Tự do - Hạnh phúc
                </p>
                <h2 className="mt-3 text-xl font-bold uppercase tracking-tight text-slate-900">
                  Hợp đồng thuê phòng trọ
                </h2>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
                  <span>
                    Mã hợp đồng:{" "}
                    <strong className="font-mono text-foreground">
                      {activeContract.contract_code}
                    </strong>
                  </span>
                  <span>•</span>
                  <StatusBadge status={activeContract.status} />
                </div>
              </div>

              {/* Parties */}
              <div className="grid gap-4 rounded-xl border border-border bg-slate-50/70 p-4 sm:grid-cols-2">
                <div className="space-y-1 text-sm">
                  <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                    Bên cho thuê (Bên A)
                  </p>
                  <p className="font-semibold text-foreground">
                    {overview?.landlord_contact?.full_name ?? "Chủ nhà trọ SmartRent"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Khu trọ: {activeContract.property_name ?? overview?.property?.name ?? "—"}
                  </p>
                  {overview?.property?.address ? (
                    <p className="text-xs text-muted-foreground">
                      Địa chỉ: {overview.property.address}
                    </p>
                  ) : null}
                  {overview?.landlord_contact?.phone ? (
                    <p className="text-xs text-muted-foreground">
                      Điện thoại: {overview.landlord_contact.phone}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1 text-sm">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                    Bên thuê phòng (Bên B)
                  </p>
                  <p className="font-semibold text-foreground">
                    {activeContract.tenant_name ?? overview?.full_name ?? "Khách thuê"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Phòng thuê:{" "}
                    <strong className="text-foreground">
                      Phòng {activeContract.room_number ?? overview?.current_room?.room_number}
                    </strong>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Điện thoại: {activeContract.tenant_phone ?? overview?.phone ?? "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Email: {overview?.email ?? "—"}
                  </p>
                </div>
              </div>

              {/* Core Terms */}
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-border p-3">
                  <dt className="text-xs text-muted-foreground">Thời hạn hợp đồng</dt>
                  <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {formatDateVN(activeContract.start_date)} → {formatDateVN(activeContract.end_date)}
                  </dd>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <dt className="text-xs text-muted-foreground">Tiền thuê hàng tháng</dt>
                  <dd className="mt-1 text-base font-bold text-indigo-700">
                    <CurrencyDisplay amount={activeContract.monthly_rent} />
                  </dd>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <dt className="text-xs text-muted-foreground">Tiền đặt cọc</dt>
                  <dd className="mt-1 text-base font-semibold text-foreground">
                    <CurrencyDisplay amount={activeContract.deposit_amount} />
                  </dd>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <dt className="text-xs text-muted-foreground">Ngày thanh toán định kỳ</dt>
                  <dd className="mt-1 text-sm font-semibold text-foreground">
                    Ngày {activeContract.payment_day} hàng tháng
                  </dd>
                </div>
              </dl>

              {/* Utility & Service Fees */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-4">
                  <h3 className="text-sm font-semibold text-foreground">Đơn giá Điện — Nước</h3>
                  <ul className="mt-2.5 space-y-1.5 text-sm">
                    <li className="flex justify-between">
                      <span className="text-muted-foreground">Đơn giá điện:</span>
                      <span className="font-semibold">
                        <CurrencyDisplay amount={activeContract.electricity_price} /> / kWh
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-muted-foreground">Đơn giá nước:</span>
                      <span className="font-semibold">
                        <CurrencyDisplay amount={activeContract.water_price} /> / m³
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border border-border p-4">
                  <h3 className="text-sm font-semibold text-foreground">Phí dịch vụ cố định</h3>
                  {Object.keys(activeContract.service_fees_json).length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">Không phát sinh phí cố định.</p>
                  ) : (
                    <ul className="mt-2.5 space-y-1.5 text-sm">
                      {Object.entries(activeContract.service_fees_json).map(([feeName, feeVal]) => (
                        <li key={feeName} className="flex justify-between">
                          <span className="capitalize text-muted-foreground">{feeName}:</span>
                          <span className="font-semibold">
                            <CurrencyDisplay amount={feeVal} /> / tháng
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Co-tenants */}
              {activeContract.co_tenants_json.length > 0 ? (
                <div className="rounded-xl border border-border p-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-foreground">
                      Danh sách người ở ghép ({activeContract.co_tenants_json.length})
                    </h3>
                  </div>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {activeContract.co_tenants_json.map((person, idx) => (
                      <div
                        key={`${person.full_name}-${idx}`}
                        className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-xs"
                      >
                        <p className="font-semibold text-foreground">{person.full_name}</p>
                        <p className="text-muted-foreground">
                          SĐT: {person.phone ?? "—"} • CCCD: {person.id_card_number ?? "—"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {activeContract.notes ? (
                <div className="rounded-xl border border-border bg-slate-50/70 p-4 text-xs text-slate-700">
                  <span className="font-semibold text-foreground">Ghi chú hợp đồng: </span>
                  {activeContract.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Handed-over Assets Section */}
          <Card id="assets" className="shadow-xs print:border-0 print:shadow-none">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <CardTitle>Biên bản tài sản bàn giao trong phòng</CardTitle>
              </div>
              <CardDescription>
                Danh sách trang thiết bị gắn với phòng {activeContract.room_number} tại thời điểm ký
                hợp đồng {activeContract.contract_code}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {activeContract.handover_assets_json.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Không có tài sản đính kèm trong biên bản bàn giao.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Mã tài sản</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Tên thiết bị</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Danh mục</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Số lượng</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Tình trạng bàn giao</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {activeContract.handover_assets_json.map((asset, idx) => (
                        <tr key={`${asset.asset_code}-${idx}`}>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                            {asset.asset_code}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-foreground">{asset.name}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">
                            {asset.category ?? "—"}
                          </td>
                          <td className="px-4 py-2.5 text-center tabular-nums">{asset.quantity}</td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={asset.condition} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
