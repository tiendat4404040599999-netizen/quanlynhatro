import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Edit3,
  Package,
  Plus,
  Trash2,
  Wrench,
} from "lucide-react";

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
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { extractApiErrorMessage } from "@/services/api";
import { assetService } from "@/services/assetService";
import { roomService } from "@/services/roomService";
import { useAuth } from "@/stores/authStore";
import type {
  AssetCategory,
  AssetCondition,
  AssetItem,
  RoomItem,
} from "@/types/domain";

interface AssetFormState {
  property_id: number;
  room_id: string;
  code: string;
  name: string;
  category: AssetCategory;
  purchase_date: string;
  purchase_price: number;
  warranty_until: string;
  condition: AssetCondition;
  notes: string;
}

export function AssetsPage() {
  const { properties, selectedPropertyId } = useAuth();
  const toast = useToast();

  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [filterPropertyId, setFilterPropertyId] = useState<string>(() =>
    selectedPropertyId ? String(selectedPropertyId) : "ALL",
  );
  const [filterRoomScope, setFilterRoomScope] = useState<string>("ALL");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [filterCondition, setFilterCondition] = useState<string>("ALL");

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [formState, setFormState] = useState<AssetFormState>(() => ({
    property_id: selectedPropertyId ?? properties[0]?.id ?? 0,
    room_id: "",
    code: "",
    name: "",
    category: "Điện lạnh",
    purchase_date: "",
    purchase_price: 0,
    warranty_until: "",
    condition: "GOOD",
    notes: "",
  }));
  const [formRooms, setFormRooms] = useState<RoomItem[]>([]);
  const [saving, setSaving] = useState(false);

  // Transfer modal
  const [transferTarget, setTransferTarget] = useState<AssetItem | null>(null);
  const [transferRooms, setTransferRooms] = useState<RoomItem[]>([]);
  const [transferRoomId, setTransferRoomId] = useState<string>("");
  const [transferCondition, setTransferCondition] = useState<string>("");
  const [transferNotes, setTransferNotes] = useState("");
  const [transferring, setTransferring] = useState(false);

  // Condition modal
  const [conditionTarget, setConditionTarget] = useState<AssetItem | null>(null);
  const [newCondition, setNewCondition] = useState<AssetCondition>("REPAIRING");
  const [conditionNotes, setConditionNotes] = useState("");
  const [updatingCondition, setUpdatingCondition] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<AssetItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setFilterPropertyId(selectedPropertyId ? String(selectedPropertyId) : "ALL");
    setFilterRoomScope("ALL");
    setPage(1);
  }, [selectedPropertyId]);

  const loadRoomsForFilter = useCallback(async () => {
    try {
      const res = await roomService.listRooms({
        property_id: filterPropertyId !== "ALL" ? Number(filterPropertyId) : undefined,
        page: 1,
        page_size: 100,
      });
      setRooms(res.items);
    } catch {
      setRooms([]);
    }
  }, [filterPropertyId]);

  useEffect(() => {
    void loadRoomsForFilter();
  }, [loadRoomsForFilter]);

  const loadAssets = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await assetService.listAssets({
        property_id: filterPropertyId !== "ALL" ? Number(filterPropertyId) : undefined,
        room_id:
          filterRoomScope !== "ALL" && filterRoomScope !== "SHARED"
            ? Number(filterRoomScope)
            : undefined,
        shared_only: filterRoomScope === "SHARED" ? true : undefined,
        category: filterCategory !== "ALL" ? (filterCategory as AssetCategory) : undefined,
        condition: filterCondition !== "ALL" ? (filterCondition as AssetCondition) : undefined,
        search: search.trim() || undefined,
        page,
        page_size: pageSize,
      });
      setAssets(res.items);
      setTotalItems(res.meta.total_items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách tài sản", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [
    filterPropertyId,
    filterRoomScope,
    filterCategory,
    filterCondition,
    search,
    page,
    toast,
  ]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const stats = useMemo(() => {
    let totalValue = 0;
    let needsAttention = 0;
    let sharedCount = 0;
    for (const item of assets) {
      totalValue += Number(item.purchase_price || 0);
      if (item.condition === "DAMAGED" || item.condition === "REPAIRING") {
        needsAttention += 1;
      }
      if (item.room_id === null) {
        sharedCount += 1;
      }
    }
    return { totalValue, needsAttention, sharedCount };
  }, [assets]);

  const loadRoomsByProperty = async (propertyId: number, setter: (items: RoomItem[]) => void) => {
    if (!propertyId) {
      setter([]);
      return;
    }
    try {
      const res = await roomService.listRooms({ property_id: propertyId, page: 1, page_size: 100 });
      setter(res.items);
    } catch {
      setter([]);
    }
  };

  const openCreateModal = () => {
    const defaultPropId =
      filterPropertyId !== "ALL" ? Number(filterPropertyId) : (properties[0]?.id ?? 0);
    setEditingAsset(null);
    setFormState({
      property_id: defaultPropId,
      room_id: "",
      code: "",
      name: "",
      category: "Điện lạnh",
      purchase_date: "",
      purchase_price: 0,
      warranty_until: "",
      condition: "GOOD",
      notes: "",
    });
    void loadRoomsByProperty(defaultPropId, setFormRooms);
    setModalOpen(true);
  };

  const openEditModal = (asset: AssetItem) => {
    setEditingAsset(asset);
    setFormState({
      property_id: asset.property_id,
      room_id: asset.room_id ? String(asset.room_id) : "",
      code: asset.code,
      name: asset.name,
      category: asset.category,
      purchase_date: asset.purchase_date ?? "",
      purchase_price: Number(asset.purchase_price),
      warranty_until: asset.warranty_until ?? "",
      condition: asset.condition,
      notes: asset.notes ?? "",
    });
    void loadRoomsByProperty(asset.property_id, setFormRooms);
    setModalOpen(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingAsset) {
        await assetService.updateAsset(editingAsset.id, {
          room_id: formState.room_id ? Number(formState.room_id) : null,
          clear_room: !formState.room_id,
          code: formState.code.trim(),
          name: formState.name.trim(),
          category: formState.category,
          purchase_date: formState.purchase_date || null,
          purchase_price: Number(formState.purchase_price),
          warranty_until: formState.warranty_until || null,
          condition: formState.condition,
          notes: formState.notes.trim() || null,
        });
        toast.success(`Đã cập nhật tài sản ${formState.code}`);
      } else {
        await assetService.createAsset({
          property_id: Number(formState.property_id),
          room_id: formState.room_id ? Number(formState.room_id) : null,
          code: formState.code.trim(),
          name: formState.name.trim(),
          category: formState.category,
          purchase_date: formState.purchase_date || null,
          purchase_price: Number(formState.purchase_price),
          warranty_until: formState.warranty_until || null,
          condition: formState.condition,
          notes: formState.notes.trim() || null,
        });
        toast.success(`Đã thêm tài sản ${formState.code}`);
      }
      setModalOpen(false);
      await loadAssets();
    } catch (err: unknown) {
      toast.error("Không thể lưu tài sản", extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const openTransferModal = (asset: AssetItem) => {
    setTransferTarget(asset);
    setTransferRoomId(asset.room_id ? String(asset.room_id) : "");
    setTransferCondition("");
    setTransferNotes("");
    void loadRoomsByProperty(asset.property_id, setTransferRooms);
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) {
      return;
    }
    setTransferring(true);
    try {
      await assetService.transferAsset(transferTarget.id, {
        target_room_id: transferRoomId ? Number(transferRoomId) : null,
        condition: transferCondition ? (transferCondition as AssetCondition) : null,
        notes: transferNotes.trim() || null,
      });
      toast.success(`Đã điều chuyển tài sản ${transferTarget.code} (đã ghi Audit Log)`);
      setTransferTarget(null);
      await loadAssets();
    } catch (err: unknown) {
      toast.error("Điều chuyển tài sản thất bại", extractApiErrorMessage(err));
    } finally {
      setTransferring(false);
    }
  };

  const openConditionModal = (asset: AssetItem) => {
    setConditionTarget(asset);
    setNewCondition(asset.condition === "GOOD" ? "REPAIRING" : asset.condition);
    setConditionNotes(asset.notes ?? "");
  };

  const handleConfirmCondition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conditionTarget) {
      return;
    }
    setUpdatingCondition(true);
    try {
      await assetService.updateAssetCondition(conditionTarget.id, {
        condition: newCondition,
        notes: conditionNotes.trim() || null,
      });
      toast.success(`Đã cập nhật tình trạng tài sản ${conditionTarget.code}`);
      setConditionTarget(null);
      await loadAssets();
    } catch (err: unknown) {
      toast.error("Cập nhật tình trạng thất bại", extractApiErrorMessage(err));
    } finally {
      setUpdatingCondition(false);
    }
  };

  const handleDeleteAsset = async () => {
    if (!deleteTarget) {
      return;
    }
    setDeleting(true);
    try {
      await assetService.deleteAsset(deleteTarget.id);
      toast.success(`Đã xóa tài sản ${deleteTarget.code}`);
      setDeleteTarget(null);
      await loadAssets();
    } catch (err: unknown) {
      toast.error("Không thể xóa tài sản", extractApiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: DataTableColumn<AssetItem>[] = [
    {
      key: "code",
      header: "Mã TS",
      render: (a) => (
        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
          {a.code}
        </code>
      ),
    },
    {
      key: "name",
      header: "Tên thiết bị / tài sản",
      render: (a) => (
        <div>
          <p className="font-medium text-foreground">{a.name}</p>
          <p className="text-xs text-muted-foreground">{a.category}</p>
        </div>
      ),
    },
    {
      key: "location",
      header: "Vị trí",
      render: (a) => (
        <div>
          <p className="font-medium text-foreground">{a.property_name}</p>
          <p className="text-xs text-muted-foreground">
            {a.room_number ? `Phòng ${a.room_number}` : "Tài sản chung / Kho"}
          </p>
        </div>
      ),
    },
    {
      key: "price",
      header: "Giá mua",
      align: "right",
      render: (a) => <CurrencyDisplay amount={a.purchase_price} />,
    },
    {
      key: "warranty",
      header: "Bảo hành đến",
      render: (a) => (
        <span className="text-xs text-muted-foreground">{a.warranty_until ?? "—"}</span>
      ),
    },
    {
      key: "condition",
      header: "Tình trạng",
      render: (a) => <StatusBadge status={a.condition} />,
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (a) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openTransferModal(a)}
            title="Điều chuyển phòng / kho"
            className="rounded-md p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => openConditionModal(a)}
            title="Cập nhật hư hỏng / bảo trì"
            className="rounded-md p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => openEditModal(a)}
            title="Sửa tài sản"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-foreground"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(a)}
            title="Xóa tài sản"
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
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Tài sản & Thiết bị</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản lý tài sản chung tòa nhà, thiết bị từng phòng, điều chuyển và theo dõi bảo hành.
          </p>
        </div>

        <Button onClick={openCreateModal} disabled={properties.length === 0}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm tài sản</span>
        </Button>
      </div>

      {/* Quick KPI Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardDescription>Tổng số tài sản (bộ lọc)</CardDescription>
            <Package className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">{totalItems}</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardDescription>Tổng giá trị (trang hiện tại)</CardDescription>
            <Package className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-700">
              <CurrencyDisplay amount={stats.totalValue} />
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardDescription>Hư hỏng / Đang sửa chữa</CardDescription>
            <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-rose-700">{stats.needsAttention}</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardDescription>Tài sản chung tòa nhà</CardDescription>
            <Wrench className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">{stats.sharedCount}</p>
          </CardContent>
        </Card>
      </section>

      <DataTable
        columns={columns}
        data={assets}
        rowKey={(a) => a.id}
        isLoading={isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo mã hoặc tên tài sản..."
        filters={
          <>
            <select
              aria-label="Lọc theo khu trọ"
              value={filterPropertyId}
              onChange={(e) => {
                setFilterPropertyId(e.target.value);
                setFilterRoomScope("ALL");
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs sm:text-sm focus:border-primary focus:outline-none"
            >
              <option value="ALL">Tất cả khu trọ</option>
              {properties.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo phòng hoặc tài sản chung"
              value={filterRoomScope}
              onChange={(e) => {
                setFilterRoomScope(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs sm:text-sm focus:border-primary focus:outline-none"
            >
              <option value="ALL">Tất cả vị trí</option>
              <option value="SHARED">Chỉ tài sản chung / kho</option>
              {rooms.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  Phòng {r.room_number}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc danh mục"
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs sm:text-sm focus:border-primary focus:outline-none"
            >
              <option value="ALL">Tất cả danh mục</option>
              <option value="Điện lạnh">Điện lạnh</option>
              <option value="Nội thất">Nội thất</option>
              <option value="PCCC">PCCC</option>
              <option value="Khác">Khác</option>
            </select>

            <select
              aria-label="Lọc tình trạng"
              value={filterCondition}
              onChange={(e) => {
                setFilterCondition(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs sm:text-sm focus:border-primary focus:outline-none"
            >
              <option value="ALL">Tất cả tình trạng</option>
              <option value="NEW">Mới</option>
              <option value="GOOD">Tốt</option>
              <option value="REPAIRING">Đang sửa chữa</option>
              <option value="DAMAGED">Hư hỏng</option>
              <option value="DISPOSED">Đã thanh lý</option>
            </select>
          </>
        }
        page={page}
        pageSize={pageSize}
        totalItems={totalItems}
        totalPages={Math.ceil(totalItems / pageSize)}
        onPageChange={setPage}
        emptyTitle="Chưa có tài sản phù hợp"
        emptyDescription="Thử thay đổi điều kiện lọc hoặc nhấn Thêm tài sản để bổ sung thiết bị."
      />

      {/* Create / Edit Asset Modal */}
      <Modal
        open={modalOpen}
        title={editingAsset ? `Chỉnh sửa tài sản ${editingAsset.code}` : "Thêm tài sản mới"}
        size="lg"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveAsset} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Khu trọ *</label>
              <select
                disabled={Boolean(editingAsset)}
                value={formState.property_id}
                onChange={(e) => {
                  const pid = Number(e.target.value);
                  setFormState((p) => ({ ...p, property_id: pid, room_id: "" }));
                  void loadRoomsByProperty(pid, setFormRooms);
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
              <label className="text-xs font-medium text-foreground">Gắn phòng (hoặc để trống)</label>
              <select
                value={formState.room_id}
                onChange={(e) => setFormState((p) => ({ ...p, room_id: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="">Tài sản chung tòa nhà / Kho</option>
                {formRooms.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    Phòng {r.room_number} (Tầng {r.floor})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Mã tài sản *</label>
              <input
                required
                value={formState.code}
                onChange={(e) => setFormState((p) => ({ ...p, code: e.target.value }))}
                placeholder="TS-P101-TV"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Tên thiết bị *</label>
              <input
                required
                value={formState.name}
                onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                placeholder="Điều hòa Daikin 9000BTU"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Danh mục</label>
              <select
                value={formState.category}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, category: e.target.value as AssetCategory }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="Điện lạnh">Điện lạnh</option>
                <option value="Nội thất">Nội thất</option>
                <option value="PCCC">PCCC</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Tình trạng</label>
              <select
                value={formState.condition}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, condition: e.target.value as AssetCondition }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="NEW">Mới</option>
                <option value="GOOD">Tốt</option>
                <option value="REPAIRING">Đang sửa chữa</option>
                <option value="DAMAGED">Hư hỏng</option>
                <option value="DISPOSED">Đã thanh lý</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Giá mua (VNĐ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={formState.purchase_price}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, purchase_price: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Ngày mua</label>
              <input
                type="date"
                value={formState.purchase_date}
                onChange={(e) => setFormState((p) => ({ ...p, purchase_date: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Bảo hành đến ngày</label>
              <input
                type="date"
                value={formState.warranty_until}
                onChange={(e) => setFormState((p) => ({ ...p, warranty_until: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Ghi chú</label>
              <textarea
                rows={2}
                value={formState.notes}
                onChange={(e) => setFormState((p) => ({ ...p, notes: e.target.value }))}
                className="w-full rounded-lg border border-input bg-background p-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Hủy
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Đang lưu..." : editingAsset ? "Lưu thay đổi" : "Thêm tài sản"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Transfer Asset Modal */}
      <Modal
        open={Boolean(transferTarget)}
        title={transferTarget ? `Điều chuyển: ${transferTarget.code}` : ""}
        description="Hệ thống tự động lưu vết điều chuyển vào Nhật ký thao tác (Audit Log)."
        onClose={() => setTransferTarget(null)}
      >
        <form onSubmit={handleConfirmTransfer} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Phòng đích / Kho chung</label>
            <select
              value={transferRoomId}
              onChange={(e) => setTransferRoomId(e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">Đưa về kho / Tài sản chung tòa nhà</option>
              {transferRooms.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  Phòng {r.room_number} (Tầng {r.floor})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Cập nhật tình trạng kèm theo (tùy chọn)
            </label>
            <select
              value={transferCondition}
              onChange={(e) => setTransferCondition(e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">Giữ nguyên tình trạng hiện tại</option>
              <option value="GOOD">Tốt</option>
              <option value="REPAIRING">Đang sửa chữa</option>
              <option value="DAMAGED">Hư hỏng</option>
              <option value="DISPOSED">Đã thanh lý</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Lý do điều chuyển</label>
            <textarea
              rows={2}
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              placeholder="Ví dụ: Chuyển sang phòng P202 hoặc rút về kho bảo hành"
              className="w-full rounded-lg border border-input bg-background p-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setTransferTarget(null)} disabled={transferring}>
              Hủy
            </Button>
            <Button type="submit" disabled={transferring}>
              {transferring ? "Đang xử lý..." : "Xác nhận điều chuyển"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Condition Update Modal */}
      <Modal
        open={Boolean(conditionTarget)}
        title={conditionTarget ? `Cập nhật tình trạng: ${conditionTarget.code}` : ""}
        onClose={() => setConditionTarget(null)}
      >
        <form onSubmit={handleConfirmCondition} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Tình trạng mới</label>
            <select
              value={newCondition}
              onChange={(e) => setNewCondition(e.target.value as AssetCondition)}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="NEW">Mới</option>
              <option value="GOOD">Tốt</option>
              <option value="REPAIRING">Đang sửa chữa / Bảo trì</option>
              <option value="DAMAGED">Hư hỏng</option>
              <option value="DISPOSED">Đã thanh lý</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Ghi chú kỹ thuật</label>
            <textarea
              rows={2}
              value={conditionNotes}
              onChange={(e) => setConditionNotes(e.target.value)}
              className="w-full rounded-lg border border-input bg-background p-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button
              variant="outline"
              onClick={() => setConditionTarget(null)}
              disabled={updatingCondition}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={updatingCondition}>
              {updatingCondition ? "Đang lưu..." : "Lưu tình trạng"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Xóa tài sản ${deleteTarget?.code ?? ""}`}
        description={`Bạn có chắc muốn xóa tài sản "${deleteTarget?.name ?? ""}" khỏi hệ thống?`}
        confirmText="Xóa tài sản"
        variant="danger"
        isLoading={deleting}
        onConfirm={handleDeleteAsset}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
