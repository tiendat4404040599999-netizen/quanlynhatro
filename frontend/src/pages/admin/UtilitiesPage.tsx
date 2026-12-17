import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Camera, RefreshCw, Save } from "lucide-react";

import {
  CurrencyDisplay,
  ImageLightboxModal,
  PageSkeleton,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { roomService } from "@/services/roomService";
import { uploadService } from "@/services/uploadService";
import { utilityService } from "@/services/utilityService";
import { useAuth } from "@/stores/authStore";
import type { RoomItem } from "@/types/domain";
import { cn } from "@/utils/cn";

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

interface UtilityRowDraft {
  room: RoomItem;
  elecOld: number;
  elecNew: string;
  waterOld: number;
  waterNew: string;
  elecRate: number;
  waterRate: number;
  meterImageUrl: string;
  previousMonth: string | null;
  alreadySaved: boolean;
}

export function UtilitiesPage() {
  const { properties, selectedPropertyId, setSelectedPropertyId } = useAuth();
  const toast = useToast();

  const [activePropertyId, setActivePropertyId] = useState<number>(
    () => selectedPropertyId ?? properties[0]?.id ?? 0,
  );
  const [month, setMonth] = useState<string>(() => getCurrentMonth());
  const [rows, setRows] = useState<UtilityRowDraft[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingAll, setSavingAll] = useState(false);
  const [uploadingRoomId, setUploadingRoomId] = useState<number | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (selectedPropertyId !== null && selectedPropertyId !== activePropertyId) {
      setActivePropertyId(selectedPropertyId);
    } else if (!activePropertyId && properties.length > 0) {
      setActivePropertyId(properties[0].id);
    }
  }, [selectedPropertyId, properties, activePropertyId]);

  const activeProperty = useMemo(
    () => properties.find((p) => p.id === activePropertyId) ?? null,
    [properties, activePropertyId],
  );

  const loadMeterGrid = useCallback(async () => {
    if (!activePropertyId) {
      setRows([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [roomsRes, suggestions, existingRes] = await Promise.all([
        roomService.listRooms({ property_id: activePropertyId, page: 1, page_size: 100 }),
        utilityService.getPreviousSuggestions(activePropertyId, month),
        utilityService.listUtilities({
          property_id: activePropertyId,
          month,
          page: 1,
          page_size: 100,
        }),
      ]);

      const suggestionMap = new Map(suggestions.map((s) => [s.room_id, s]));
      const existingMap = new Map(existingRes.items.map((r) => [r.room_id, r]));
      const defaultElecRate = Number(activeProperty?.default_electricity_price ?? 3800);
      const defaultWaterRate = Number(activeProperty?.default_water_price ?? 28000);

      // Show occupied rooms first, followed by other rooms
      const sortedRooms = [...roomsRes.items].sort((a, b) => {
        if (a.status === "OCCUPIED" && b.status !== "OCCUPIED") return -1;
        if (a.status !== "OCCUPIED" && b.status === "OCCUPIED") return 1;
        return a.room_number.localeCompare(b.room_number);
      });

      const drafts: UtilityRowDraft[] = sortedRooms.map((room) => {
        const existing = existingMap.get(room.id);
        const sugg = suggestionMap.get(room.id);
        const elecOld = existing ? existing.elec_old : (sugg?.suggested_elec_old ?? 0);
        const waterOld = existing ? existing.water_old : (sugg?.suggested_water_old ?? 0);

        return {
          room,
          elecOld,
          elecNew: existing ? String(existing.elec_new) : "",
          waterOld,
          waterNew: existing ? String(existing.water_new) : "",
          elecRate: defaultElecRate,
          waterRate: defaultWaterRate,
          meterImageUrl: existing?.meter_image_url ?? "",
          previousMonth: sugg?.previous_month ?? null,
          alreadySaved: Boolean(existing),
        };
      });

      setRows(drafts);
    } catch (err: unknown) {
      toast.error("Không thể tải bảng chốt điện nước", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [activePropertyId, month, activeProperty, toast]);

  useEffect(() => {
    void loadMeterGrid();
  }, [loadMeterGrid]);

  const updateRowField = (
    roomId: number,
    field: "elecOld" | "elecNew" | "waterOld" | "waterNew" | "meterImageUrl",
    value: string | number,
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.room.id === roomId ? { ...row, [field]: value } : row)),
    );
  };

  const handleUploadMeterPhoto = async (roomId: number, file: File) => {
    setUploadingRoomId(roomId);
    try {
      const uploaded = await uploadService.uploadImage(file, "meters");
      updateRowField(roomId, "meterImageUrl", uploaded.url);
      toast.success("Đã tải ảnh công tơ lên");
    } catch (err: unknown) {
      toast.error("Tải ảnh công tơ thất bại", extractApiErrorMessage(err));
    } finally {
      setUploadingRoomId(null);
    }
  };

  const rowEvaluations = useMemo(() => {
    return rows.map((row) => {
      const hasElecNew = row.elecNew.trim() !== "";
      const hasWaterNew = row.waterNew.trim() !== "";
      const elecNewVal = hasElecNew ? Number(row.elecNew) : null;
      const waterNewVal = hasWaterNew ? Number(row.waterNew) : null;

      const elecInvalid =
        elecNewVal !== null && (Number.isNaN(elecNewVal) || elecNewVal < row.elecOld);
      const waterInvalid =
        waterNewVal !== null && (Number.isNaN(waterNewVal) || waterNewVal < row.waterOld);

      const elecUsed =
        elecNewVal !== null && !elecInvalid ? Math.max(0, elecNewVal - row.elecOld) : 0;
      const waterUsed =
        waterNewVal !== null && !waterInvalid ? Math.max(0, waterNewVal - row.waterOld) : 0;

      const estimatedCost = elecUsed * row.elecRate + waterUsed * row.waterRate;
      const isComplete =
        elecNewVal !== null && waterNewVal !== null && !elecInvalid && !waterInvalid;

      return {
        row,
        elecNewVal,
        waterNewVal,
        elecInvalid,
        waterInvalid,
        elecUsed,
        waterUsed,
        estimatedCost,
        isComplete,
      };
    });
  }, [rows]);

  const hasAnyError = rowEvaluations.some((ev) => ev.elecInvalid || ev.waterInvalid);
  const readyCount = rowEvaluations.filter((ev) => ev.isComplete).length;

  const handleBulkSave = async () => {
    if (!activePropertyId || hasAnyError) {
      return;
    }
    const payloadReadings = rowEvaluations
      .filter((ev) => ev.isComplete && ev.elecNewVal !== null && ev.waterNewVal !== null)
      .map((ev) => ({
        room_id: ev.row.room.id,
        elec_old: ev.row.elecOld,
        elec_new: ev.elecNewVal!,
        water_old: ev.row.waterOld,
        water_new: ev.waterNewVal!,
        meter_image_url: ev.row.meterImageUrl || null,
      }));

    if (payloadReadings.length === 0) {
      toast.warning("Vui lòng nhập đầy đủ số điện mới và nước mới cho ít nhất 1 phòng");
      return;
    }

    setSavingAll(true);
    try {
      const saved = await utilityService.bulkRecordUtilities({
        property_id: activePropertyId,
        month,
        readings: payloadReadings,
      });
      toast.success(`Đã lưu chỉ số điện-nước cho ${saved.length} phòng kỳ ${month}`);
      await loadMeterGrid();
    } catch (err: unknown) {
      toast.error("Lưu chỉ số hàng loạt thất bại", extractApiErrorMessage(err));
    } finally {
      setSavingAll(false);
    }
  };

  if (isLoading && rows.length === 0) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Chốt Điện — Nước nhanh</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Chỉnh sửa trực tiếp theo tòa nhà, tự động gợi ý chỉ số tháng trước và tính thành tiền dự kiến.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Chọn khu trọ"
            value={activePropertyId}
            onChange={(e) => {
              const pid = Number(e.target.value);
              setActivePropertyId(pid);
              setSelectedPropertyId(pid);
            }}
            className="h-9 rounded-lg border border-input bg-card px-3 text-sm"
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            aria-label="Chọn tháng chốt"
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) {
                setMonth(e.target.value);
              }
            }}
            className="h-9 rounded-lg border border-input bg-card px-3 text-sm"
          />

          <Button variant="outline" size="sm" onClick={() => void loadMeterGrid()} disabled={isLoading}>
            <RefreshCw
              className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            <span>Tải lại</span>
          </Button>

          <Button
            onClick={() => void handleBulkSave()}
            disabled={savingAll || hasAnyError || readyCount === 0}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>
              {savingAll ? "Đang lưu..." : `Lưu toàn bộ (${readyCount} phòng)`}
            </span>
          </Button>
        </div>
      </div>

      {hasAnyError ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Có phòng đang nhập chỉ số mới nhỏ hơn chỉ số cũ. Vui lòng kiểm tra các ô viền đỏ.</span>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-50/90 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Phòng & Khách thuê</th>
                <th className="px-3 py-3">Điện cũ</th>
                <th className="px-3 py-3">Điện mới</th>
                <th className="px-3 py-3 text-right">Dùng (kWh)</th>
                <th className="px-3 py-3">Nước cũ</th>
                <th className="px-3 py-3">Nước mới</th>
                <th className="px-3 py-3 text-right">Dùng (m³)</th>
                <th className="px-3 py-3 text-right">Thành tiền dự kiến</th>
                <th className="px-4 py-3 text-center">Ảnh công tơ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rowEvaluations.map((ev) => {
                const { row, elecInvalid, waterInvalid, elecUsed, waterUsed, estimatedCost } = ev;
                return (
                  <tr
                    key={row.room.id}
                    className={cn(
                      "transition-colors hover:bg-slate-50/60",
                      row.alreadySaved && "bg-emerald-50/20",
                    )}
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-foreground">{row.room.room_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {row.room.current_tenant?.full_name ?? "Phòng chưa có khách"}
                      </p>
                      {row.previousMonth ? (
                        <p className="text-[11px] text-slate-400">
                          Số cũ từ {row.previousMonth}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        value={row.elecOld}
                        onChange={(e) =>
                          updateRowField(row.room.id, "elecOld", Number(e.target.value))
                        }
                        className="h-8 w-20 rounded-md border border-input bg-slate-50 px-2 font-mono text-xs"
                      />
                    </td>

                    <td className="px-3 py-3">
                      <div className="space-y-1">
                        <input
                          type="number"
                          min={0}
                          placeholder="Nhập số"
                          value={row.elecNew}
                          onChange={(e) =>
                            updateRowField(row.room.id, "elecNew", e.target.value)
                          }
                          className={cn(
                            "h-8 w-24 rounded-md border px-2 font-mono text-xs focus:outline-none",
                            elecInvalid
                              ? "border-rose-500 bg-rose-50 text-rose-700"
                              : "border-input bg-background focus:border-primary",
                          )}
                        />
                        {elecInvalid ? (
                          <p className="text-[10px] font-semibold text-rose-600">
                            &lt; số cũ!
                          </p>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-indigo-700">
                      {elecUsed}
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        value={row.waterOld}
                        onChange={(e) =>
                          updateRowField(row.room.id, "waterOld", Number(e.target.value))
                        }
                        className="h-8 w-20 rounded-md border border-input bg-slate-50 px-2 font-mono text-xs"
                      />
                    </td>

                    <td className="px-3 py-3">
                      <div className="space-y-1">
                        <input
                          type="number"
                          min={0}
                          placeholder="Nhập số"
                          value={row.waterNew}
                          onChange={(e) =>
                            updateRowField(row.room.id, "waterNew", e.target.value)
                          }
                          className={cn(
                            "h-8 w-24 rounded-md border px-2 font-mono text-xs focus:outline-none",
                            waterInvalid
                              ? "border-rose-500 bg-rose-50 text-rose-700"
                              : "border-input bg-background focus:border-primary",
                          )}
                        />
                        {waterInvalid ? (
                          <p className="text-[10px] font-semibold text-rose-600">
                            &lt; số cũ!
                          </p>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-indigo-700">
                      {waterUsed}
                    </td>

                    <td className="px-3 py-3 text-right font-semibold text-foreground">
                      <CurrencyDisplay amount={estimatedCost} />
                    </td>

                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-slate-50 px-2 py-1 text-[11px] font-medium hover:bg-slate-100">
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {uploadingRoomId === row.room.id ? "..." : "Tải ảnh"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleUploadMeterPhoto(row.room.id, file);
                              }
                            }}
                          />
                        </label>
                        {row.meterImageUrl ? (
                          <button
                            type="button"
                            onClick={() => setLightboxImageUrl(row.meterImageUrl)}
                            className="text-[11px] font-medium text-emerald-700 underline"
                          >
                            Xem ảnh
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ImageLightboxModal
        open={lightboxImageUrl !== null}
        imageUrl={lightboxImageUrl}
        title="Ảnh chỉ số công tơ điện nước"
        onClose={() => setLightboxImageUrl(null)}
      />
    </div>
  );
}
