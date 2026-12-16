import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Edit3,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  User,
  Wrench,
} from "lucide-react";

import {
  ConfirmDialog,
  CurrencyDisplay,
  DataTable,
  type DataTableColumn,
  Modal,
  PageSkeleton,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { extractApiErrorMessage } from "@/services/api";
import { assetService } from "@/services/assetService";
import { invoiceService } from "@/services/invoiceService";
import { propertyService } from "@/services/propertyService";
import { roomService } from "@/services/roomService";
import { ticketService } from "@/services/ticketService";
import { useAuth } from "@/stores/authStore";
import type {
  AssetItem,
  InvoiceItem,
  PropertySummary,
  RoomItem,
  RoomStatus,
} from "@/types/domain";
import { cn } from "@/utils/cn";

const ROOM_CARD_ACCENT: Record<RoomStatus, string> = {
  AVAILABLE: "border-t-4 border-t-emerald-500",
  OCCUPIED: "border-t-4 border-t-indigo-600",
  RESERVED: "border-t-4 border-t-amber-500",
  MAINTENANCE: "border-t-4 border-t-rose-500",
};

interface PropertyFormState {
  name: string;
  address: string;
  total_floors: number;
  bank_name: string;
  bank_bin: string;
  bank_account_no: string;
  bank_account_name: string;
  default_electricity_price: number;
  default_water_price: number;
  description: string;
}

const EMPTY_PROP_FORM: PropertyFormState = {
  name: "",
  address: "",
  total_floors: 3,
  bank_name: "Vietcombank",
  bank_bin: "970436",
  bank_account_no: "",
  bank_account_name: "",
  default_electricity_price: 3800,
  default_water_price: 28000,
  description: "",
};

interface RoomFormState {
  room_number: string;
  floor: number;
  area_sqm: number;
  base_rent: number;
  max_occupants: number;
  status: RoomStatus;
  description: string;
}

const EMPTY_ROOM_FORM: RoomFormState = {
  room_number: "",
  floor: 1,
  area_sqm: 22,
  base_rent: 3800000,
  max_occupants: 2,
  status: "AVAILABLE",
  description: "",
};

export function PropertiesRoomsPage() {
  const { user, properties, selectedPropertyId, setSelectedPropertyId, refreshProperties } =
    useAuth();
  const toast = useToast();
  const isLandlord = user?.role === "LANDLORD";

  const [activePropertyId, setActivePropertyId] = useState<number | null>(
    () => selectedPropertyId ?? properties[0]?.id ?? null,
  );
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [openTicketCountByRoom, setOpenTicketCountByRoom] = useState<Record<number, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [searchRoom, setSearchRoom] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [floorFilter, setFloorFilter] = useState<string>("ALL");

  // Property modal state
  const [propModalOpen, setPropModalOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PropertySummary | null>(null);
  const [propForm, setPropForm] = useState<PropertyFormState>(EMPTY_PROP_FORM);
  const [propSaving, setPropSaving] = useState(false);
  const [deletePropConfirm, setDeletePropConfirm] = useState<PropertySummary | null>(null);
  const [propDeleting, setPropDeleting] = useState(false);

  // Room modal state
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomForm, setRoomForm] = useState<RoomFormState>(EMPTY_ROOM_FORM);
  const [roomSaving, setRoomSaving] = useState(false);

  // Bulk room modal state
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    floor: 2,
    from_number: 201,
    to_number: 206,
    prefix: "P",
    area_sqm: 24,
    base_rent: 4000000,
    max_occupants: 2,
    status: "AVAILABLE" as RoomStatus,
    skip_existing: true,
  });
  const [bulkSaving, setBulkSaving] = useState(false);

  // Room detail modal state
  const [detailRoom, setDetailRoom] = useState<RoomItem | null>(null);
  const [detailAssets, setDetailAssets] = useState<AssetItem[]>([]);
  const [detailInvoices, setDetailInvoices] = useState<InvoiceItem[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deleteRoomConfirm, setDeleteRoomConfirm] = useState<RoomItem | null>(null);
  const [roomDeleting, setRoomDeleting] = useState(false);

  useEffect(() => {
    if (selectedPropertyId !== null && selectedPropertyId !== activePropertyId) {
      setActivePropertyId(selectedPropertyId);
    } else if (activePropertyId === null && properties.length > 0) {
      setActivePropertyId(properties[0].id);
    }
  }, [selectedPropertyId, properties, activePropertyId]);

  const activeProperty = useMemo(
    () => properties.find((p) => p.id === activePropertyId) ?? null,
    [properties, activePropertyId],
  );

  const loadRoomsAndTickets = useCallback(async () => {
    if (!activePropertyId) {
      setRooms([]);
      setOpenTicketCountByRoom({});
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [roomsRes, openTicketsRes, inProgressTicketsRes] = await Promise.all([
        roomService.listRooms({ property_id: activePropertyId, page: 1, page_size: 100 }),
        ticketService.listTickets({
          property_id: activePropertyId,
          status: "OPEN",
          page: 1,
          page_size: 100,
        }),
        ticketService.listTickets({
          property_id: activePropertyId,
          status: "IN_PROGRESS",
          page: 1,
          page_size: 100,
        }),
      ]);
      setRooms(roomsRes.items);

      const counts: Record<number, number> = {};
      for (const tk of [...openTicketsRes.items, ...inProgressTicketsRes.items]) {
        counts[tk.room_id] = (counts[tk.room_id] ?? 0) + 1;
      }
      setOpenTicketCountByRoom(counts);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách phòng", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [activePropertyId, toast]);

  useEffect(() => {
    void loadRoomsAndTickets();
  }, [loadRoomsAndTickets]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) {
        return false;
      }
      if (floorFilter !== "ALL" && r.floor !== Number(floorFilter)) {
        return false;
      }
      if (searchRoom.trim()) {
        const kw = searchRoom.trim().toLowerCase();
        const matchRoom = r.room_number.toLowerCase().includes(kw);
        const matchTenant = r.current_tenant?.full_name.toLowerCase().includes(kw) ?? false;
        return matchRoom || matchTenant;
      }
      return true;
    });
  }, [rooms, statusFilter, floorFilter, searchRoom]);

  const roomsByFloor = useMemo(() => {
    const map = new Map<number, RoomItem[]>();
    for (const room of filteredRooms) {
      const bucket = map.get(room.floor) ?? [];
      bucket.push(room);
      map.set(room.floor, bucket);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredRooms]);

  const availableFloors = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b),
    [rooms],
  );

  // Property Handlers
  const openCreatePropertyModal = () => {
    setEditingProperty(null);
    setPropForm(EMPTY_PROP_FORM);
    setPropModalOpen(true);
  };

  const openEditPropertyModal = (prop: PropertySummary) => {
    setEditingProperty(prop);
    setPropForm({
      name: prop.name,
      address: prop.address,
      total_floors: prop.total_floors,
      bank_name: prop.bank_name ?? "",
      bank_bin: prop.bank_bin ?? "",
      bank_account_no: prop.bank_account_no ?? "",
      bank_account_name: prop.bank_account_name ?? "",
      default_electricity_price: Number(prop.default_electricity_price),
      default_water_price: Number(prop.default_water_price),
      description: prop.description ?? "",
    });
    setPropModalOpen(true);
  };

  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    setPropSaving(true);
    try {
      const payload = {
        name: propForm.name.trim(),
        address: propForm.address.trim(),
        total_floors: Number(propForm.total_floors),
        bank_name: propForm.bank_name.trim() || null,
        bank_bin: propForm.bank_bin.trim() || null,
        bank_account_no: propForm.bank_account_no.trim() || null,
        bank_account_name: propForm.bank_account_name.trim() || null,
        default_electricity_price: Number(propForm.default_electricity_price),
        default_water_price: Number(propForm.default_water_price),
        description: propForm.description.trim() || null,
      };
      if (editingProperty) {
        await propertyService.updateProperty(editingProperty.id, payload);
        toast.success("Cập nhật khu trọ thành công");
      } else {
        const created = await propertyService.createProperty(payload);
        setActivePropertyId(created.id);
        setSelectedPropertyId(created.id);
        toast.success("Tạo khu trọ mới thành công");
      }
      setPropModalOpen(false);
      await refreshProperties();
    } catch (err: unknown) {
      toast.error("Không thể lưu khu trọ", extractApiErrorMessage(err));
    } finally {
      setPropSaving(false);
    }
  };

  const handleDeleteProperty = async () => {
    if (!deletePropConfirm) {
      return;
    }
    setPropDeleting(true);
    try {
      await propertyService.deleteProperty(deletePropConfirm.id);
      toast.success(`Đã xóa khu trọ "${deletePropConfirm.name}"`);
      setDeletePropConfirm(null);
      setSelectedPropertyId(null);
      setActivePropertyId(null);
      await refreshProperties();
    } catch (err: unknown) {
      toast.error("Không thể xóa khu trọ", extractApiErrorMessage(err));
    } finally {
      setPropDeleting(false);
    }
  };

  // Room Handlers
  const openCreateRoomModal = () => {
    setEditingRoom(null);
    setRoomForm(EMPTY_ROOM_FORM);
    setRoomModalOpen(true);
  };

  const openEditRoomModal = (room: RoomItem) => {
    setEditingRoom(room);
    setRoomForm({
      room_number: room.room_number,
      floor: room.floor,
      area_sqm: room.area_sqm,
      base_rent: Number(room.base_rent),
      max_occupants: room.max_occupants,
      status: room.status,
      description: room.description ?? "",
    });
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePropertyId) {
      return;
    }
    setRoomSaving(true);
    try {
      if (editingRoom) {
        const updated = await roomService.updateRoom(editingRoom.id, {
          ...roomForm,
          description: roomForm.description.trim() || null,
        });
        toast.success(`Đã cập nhật phòng ${updated.room_number}`);
        if (detailRoom?.id === updated.id) {
          setDetailRoom(updated);
        }
      } else {
        const created = await roomService.createRoom({
          property_id: activePropertyId,
          ...roomForm,
          description: roomForm.description.trim() || null,
        });
        toast.success(`Đã thêm phòng ${created.room_number}`);
      }
      setRoomModalOpen(false);
      await Promise.all([loadRoomsAndTickets(), refreshProperties()]);
    } catch (err: unknown) {
      toast.error("Không thể lưu thông tin phòng", extractApiErrorMessage(err));
    } finally {
      setRoomSaving(false);
    }
  };

  const handleBulkCreateRooms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePropertyId) {
      return;
    }
    setBulkSaving(true);
    try {
      const result = await roomService.bulkCreateRooms({
        property_id: activePropertyId,
        ...bulkForm,
      });
      toast.success(
        `Đã tạo ${result.created_count} phòng`,
        result.skipped_room_numbers.length > 0
          ? `Bỏ qua phòng đã tồn tại: ${result.skipped_room_numbers.join(", ")}`
          : undefined,
      );
      setBulkModalOpen(false);
      await Promise.all([loadRoomsAndTickets(), refreshProperties()]);
    } catch (err: unknown) {
      toast.error("Tạo phòng hàng loạt thất bại", extractApiErrorMessage(err));
    } finally {
      setBulkSaving(false);
    }
  };

  const openRoomDetail = async (room: RoomItem) => {
    setDetailRoom(room);
    setDetailLoading(true);
    setDetailAssets([]);
    setDetailInvoices([]);
    try {
      const [assetsRes, invoicesRes] = await Promise.all([
        assetService.listAssets({ room_id: room.id, page: 1, page_size: 50 }),
        invoiceService.listInvoices({ room_id: room.id, page: 1, page_size: 12 }),
      ]);
      setDetailAssets(assetsRes.items);
      setDetailInvoices(invoicesRes.items);
    } catch (err: unknown) {
      toast.error("Không thể tải chi tiết phòng", extractApiErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!deleteRoomConfirm) {
      return;
    }
    setRoomDeleting(true);
    try {
      await roomService.deleteRoom(deleteRoomConfirm.id);
      toast.success(`Đã xóa phòng ${deleteRoomConfirm.room_number}`);
      setDeleteRoomConfirm(null);
      setDetailRoom(null);
      await Promise.all([loadRoomsAndTickets(), refreshProperties()]);
    } catch (err: unknown) {
      toast.error("Không thể xóa phòng", extractApiErrorMessage(err));
    } finally {
      setRoomDeleting(false);
    }
  };

  const roomColumns: DataTableColumn<RoomItem>[] = [
    {
      key: "room_number",
      header: "Số phòng",
      render: (r) => <span className="font-semibold text-foreground">{r.room_number}</span>,
    },
    {
      key: "floor",
      header: "Tầng",
      render: (r) => <span>Tầng {r.floor}</span>,
    },
    {
      key: "area_sqm",
      header: "Diện tích",
      render: (r) => <span className="tabular-nums">{r.area_sqm} m²</span>,
    },
    {
      key: "base_rent",
      header: "Giá thuê",
      align: "right",
      render: (r) => <CurrencyDisplay amount={r.base_rent} />,
    },
    {
      key: "tenant",
      header: "Khách đang thuê",
      render: (r) =>
        r.current_tenant ? (
          <div>
            <p className="font-medium text-foreground">{r.current_tenant.full_name}</p>
            <p className="text-xs text-muted-foreground">{r.current_tenant.phone}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Chưa có khách</span>
        ),
    },
    {
      key: "tickets",
      header: "Ticket mở",
      align: "center",
      render: (r) => {
        const count = openTicketCountByRoom[r.id] ?? 0;
        return count > 0 ? (
          <StatusBadge status="OPEN" label={`${count} yêu cầu`} />
        ) : (
          <span className="text-xs text-slate-400">0</span>
        );
      },
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  if (properties.length === 0 && isLoading) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Nhà trọ & Sơ đồ phòng</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản lý danh sách tòa nhà, cấu hình ngân hàng VietQR và theo dõi trạng thái từng phòng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isLandlord ? (
            <Button onClick={openCreatePropertyModal}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm khu trọ</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Property Switcher Tabs */}
      {properties.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <Building2 className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-foreground">Chưa có khu trọ nào</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hãy tạo khu trọ đầu tiên để bắt đầu quản lý tầng, phòng và hợp đồng.
          </p>
          {isLandlord ? (
            <Button className="mt-4" onClick={openCreatePropertyModal}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm khu trọ</span>
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex flex-wrap items-center gap-2">
              {properties.map((prop) => {
                const isSelected = prop.id === activePropertyId;
                return (
                  <button
                    key={prop.id}
                    type="button"
                    onClick={() => {
                      setActivePropertyId(prop.id);
                      setSelectedPropertyId(prop.id);
                      setFloorFilter("ALL");
                    }}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors",
                      isSelected
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-border bg-card text-slate-600 hover:bg-slate-50 hover:text-foreground",
                    )}
                  >
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    <span>{prop.name}</span>
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                      {prop.total_rooms}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeProperty ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditPropertyModal(activeProperty)}
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sửa khu trọ</span>
                </Button>
                {isLandlord ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => setDeletePropConfirm(activeProperty)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Xóa</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Active Property Meta Bar */}
          {activeProperty ? (
            <div className="grid gap-3 rounded-xl border border-border bg-card p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-muted-foreground">Địa chỉ cơ sở</p>
                <p className="mt-1 font-medium text-foreground">{activeProperty.address}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Tài khoản nhận VietQR</p>
                <p className="mt-1 font-medium text-foreground">
                  {activeProperty.bank_name && activeProperty.bank_account_no
                    ? `${activeProperty.bank_name} — ${activeProperty.bank_account_no}`
                    : "Chưa cấu hình ngân hàng"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Đơn giá Điện / Nước mặc định</p>
                <p className="mt-1 font-medium text-foreground">
                  <CurrencyDisplay amount={activeProperty.default_electricity_price} /> /kWh ·{" "}
                  <CurrencyDisplay amount={activeProperty.default_water_price} /> /m³
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Cơ cấu {activeProperty.total_floors} tầng</p>
                <p className="mt-1 font-medium text-foreground">
                  {activeProperty.occupied_rooms} thuê · {activeProperty.available_rooms} trống ·{" "}
                  {activeProperty.reserved_rooms} cọc · {activeProperty.maintenance_rooms} bảo trì
                </p>
              </div>
            </div>
          ) : null}

          {/* Room Controls Toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchRoom}
                  onChange={(e) => setSearchRoom(e.target.value)}
                  placeholder="Tìm số phòng hoặc tên khách..."
                  className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm focus:border-primary focus:outline-none"
                />
              </div>

              <select
                aria-label="Lọc trạng thái phòng"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="AVAILABLE">Còn trống</option>
                <option value="OCCUPIED">Đang thuê</option>
                <option value="RESERVED">Đã cọc</option>
                <option value="MAINTENANCE">Đang bảo trì</option>
              </select>

              <select
                aria-label="Lọc theo tầng"
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              >
                <option value="ALL">Tất cả tầng</option>
                {availableFloors.map((fl) => (
                  <option key={fl} value={String(fl)}>
                    Tầng {fl}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                    viewMode === "grid"
                      ? "bg-card text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-foreground",
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sơ đồ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                    viewMode === "table"
                      ? "bg-card text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-foreground",
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bảng</span>
                </button>
              </div>

              <Button variant="outline" size="sm" onClick={() => setBulkModalOpen(true)}>
                <Layers className="h-4 w-4" aria-hidden="true" />
                <span>Tạo nhanh hàng loạt</span>
              </Button>

              <Button size="sm" onClick={openCreateRoomModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm phòng</span>
              </Button>
            </div>
          </div>

          {/* Room Display: Grid View or Table View */}
          {viewMode === "table" ? (
            <DataTable
              columns={roomColumns}
              data={filteredRooms}
              rowKey={(r) => r.id}
              isLoading={isLoading}
              onRowClick={(r) => void openRoomDetail(r)}
              emptyTitle="Không tìm thấy phòng phù hợp"
              emptyDescription="Thử thay đổi bộ lọc trạng thái/tầng hoặc thêm phòng mới cho khu trọ."
            />
          ) : isLoading ? (
            <PageSkeleton />
          ) : roomsByFloor.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
              <p className="text-sm font-semibold text-foreground">Chưa có phòng nào phù hợp</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Nhấn "Thêm phòng" hoặc "Tạo nhanh hàng loạt" để khởi tạo sơ đồ phòng theo tầng.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {roomsByFloor.map(([floorNum, floorRooms]) => (
                <section key={floorNum} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-foreground">
                      Tầng {floorNum}{" "}
                      <span className="ml-1 font-normal text-muted-foreground">
                        ({floorRooms.length} phòng)
                      </span>
                    </h2>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {floorRooms.map((room) => {
                      const openTickets = openTicketCountByRoom[room.id] ?? 0;
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => void openRoomDetail(room)}
                          className={cn(
                            "flex flex-col justify-between rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-all hover:border-indigo-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            ROOM_CARD_ACCENT[room.status],
                          )}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-lg font-bold tracking-tight text-foreground">
                                  {room.room_number}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {room.area_sqm} m² · Tối đa {room.max_occupants} người
                                </p>
                              </div>
                              <StatusBadge status={room.status} />
                            </div>

                            <p className="mt-3 text-base font-bold text-indigo-700">
                              <CurrencyDisplay amount={room.base_rent} />
                              <span className="text-xs font-normal text-muted-foreground">/tháng</span>
                            </p>
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                            <span className="flex min-w-0 items-center gap-1.5 text-slate-600">
                              <User className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                              <span className="truncate">
                                {room.current_tenant
                                  ? room.current_tenant.full_name
                                  : "Chưa có khách thuê"}
                              </span>
                            </span>

                            {openTickets > 0 ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                <Wrench className="h-3 w-3" aria-hidden="true" />
                                {openTickets}
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* Property Create / Edit Modal */}
      <Modal
        open={propModalOpen}
        title={editingProperty ? `Chỉnh sửa: ${editingProperty.name}` : "Thêm khu trọ mới"}
        description="Cấu hình thông tin cơ sở, tài khoản nhận VietQR và đơn giá điện nước mặc định."
        size="lg"
        onClose={() => setPropModalOpen(false)}
      >
        <form id="property-form" onSubmit={handleSaveProperty} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Tên khu trọ *</label>
              <input
                required
                value={propForm.name}
                onChange={(e) => setPropForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ví dụ: Khu trọ Cầu Giấy"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Địa chỉ *</label>
              <input
                required
                value={propForm.address}
                onChange={(e) => setPropForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Số nhà, ngõ, phường, quận/huyện, thành phố"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Tổng số tầng *</label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={propForm.total_floors}
                onChange={(e) =>
                  setPropForm((p) => ({ ...p, total_floors: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Đơn giá điện (VNĐ/kWh)</label>
              <input
                type="number"
                min={0}
                required
                value={propForm.default_electricity_price}
                onChange={(e) =>
                  setPropForm((p) => ({
                    ...p,
                    default_electricity_price: Number(e.target.value),
                  }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Đơn giá nước (VNĐ/m³)</label>
              <input
                type="number"
                min={0}
                required
                value={propForm.default_water_price}
                onChange={(e) =>
                  setPropForm((p) => ({ ...p, default_water_price: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Ngân hàng (VietQR)</label>
              <input
                value={propForm.bank_name}
                onChange={(e) => setPropForm((p) => ({ ...p, bank_name: e.target.value }))}
                placeholder="Vietcombank / MB Bank / Techcombank"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Mã BIN ngân hàng (VietQR)</label>
              <input
                value={propForm.bank_bin}
                onChange={(e) => setPropForm((p) => ({ ...p, bank_bin: e.target.value }))}
                placeholder="970436 (VCB), 970422 (MB)"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Số tài khoản nhận tiền</label>
              <input
                value={propForm.bank_account_no}
                onChange={(e) => setPropForm((p) => ({ ...p, bank_account_no: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">
                Tên chủ tài khoản (không dấu)
              </label>
              <input
                value={propForm.bank_account_name}
                onChange={(e) => setPropForm((p) => ({ ...p, bank_account_name: e.target.value }))}
                placeholder="NGUYEN MINH QUAN"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Mô tả</label>
              <textarea
                rows={2}
                value={propForm.description}
                onChange={(e) => setPropForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-lg border border-input bg-background p-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setPropModalOpen(false)} disabled={propSaving}>
              Hủy
            </Button>
            <Button type="submit" disabled={propSaving}>
              {propSaving ? "Đang lưu..." : editingProperty ? "Lưu thay đổi" : "Tạo khu trọ"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Room Create / Edit Modal */}
      <Modal
        open={roomModalOpen}
        title={editingRoom ? `Sửa phòng ${editingRoom.room_number}` : "Thêm phòng mới"}
        onClose={() => setRoomModalOpen(false)}
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Số phòng *</label>
              <input
                required
                value={roomForm.room_number}
                onChange={(e) => setRoomForm((p) => ({ ...p, room_number: e.target.value }))}
                placeholder="P203"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Tầng *</label>
              <input
                type="number"
                min={1}
                max={activeProperty?.total_floors ?? 100}
                required
                value={roomForm.floor}
                onChange={(e) => setRoomForm((p) => ({ ...p, floor: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Diện tích (m²) *</label>
              <input
                type="number"
                step="0.5"
                min={1}
                required
                value={roomForm.area_sqm}
                onChange={(e) => setRoomForm((p) => ({ ...p, area_sqm: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Giá thuê cơ bản (VNĐ) *</label>
              <input
                type="number"
                min={0}
                step={50000}
                required
                value={roomForm.base_rent}
                onChange={(e) => setRoomForm((p) => ({ ...p, base_rent: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Số người tối đa *</label>
              <input
                type="number"
                min={1}
                max={20}
                required
                value={roomForm.max_occupants}
                onChange={(e) =>
                  setRoomForm((p) => ({ ...p, max_occupants: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Trạng thái</label>
              <select
                value={roomForm.status}
                onChange={(e) =>
                  setRoomForm((p) => ({ ...p, status: e.target.value as RoomStatus }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              >
                <option value="AVAILABLE">Còn trống</option>
                <option value="OCCUPIED">Đang thuê</option>
                <option value="RESERVED">Đã cọc</option>
                <option value="MAINTENANCE">Đang bảo trì</option>
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-foreground">Mô tả</label>
              <textarea
                rows={2}
                value={roomForm.description}
                onChange={(e) => setRoomForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-lg border border-input bg-background p-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setRoomModalOpen(false)} disabled={roomSaving}>
              Hủy
            </Button>
            <Button type="submit" disabled={roomSaving}>
              {roomSaving ? "Đang lưu..." : editingRoom ? "Cập nhật" : "Thêm phòng"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Create Rooms Modal */}
      <Modal
        open={bulkModalOpen}
        title="Tạo nhanh hàng loạt phòng theo tầng"
        description="Ví dụ: Tiền tố 'P', từ số 201 đến 206 sẽ tạo các phòng P201..P206."
        onClose={() => setBulkModalOpen(false)}
      >
        <form onSubmit={handleBulkCreateRooms} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Tầng *</label>
              <input
                type="number"
                min={1}
                max={activeProperty?.total_floors ?? 100}
                required
                value={bulkForm.floor}
                onChange={(e) => setBulkForm((p) => ({ ...p, floor: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Tiền tố phòng</label>
              <input
                value={bulkForm.prefix}
                onChange={(e) => setBulkForm((p) => ({ ...p, prefix: e.target.value }))}
                placeholder="P"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Từ số *</label>
              <input
                type="number"
                min={1}
                required
                value={bulkForm.from_number}
                onChange={(e) =>
                  setBulkForm((p) => ({ ...p, from_number: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Đến số *</label>
              <input
                type="number"
                min={bulkForm.from_number}
                required
                value={bulkForm.to_number}
                onChange={(e) => setBulkForm((p) => ({ ...p, to_number: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Diện tích (m²)</label>
              <input
                type="number"
                step="0.5"
                min={1}
                required
                value={bulkForm.area_sqm}
                onChange={(e) => setBulkForm((p) => ({ ...p, area_sqm: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Giá thuê (VNĐ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                required
                value={bulkForm.base_rent}
                onChange={(e) => setBulkForm((p) => ({ ...p, base_rent: Number(e.target.value) }))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={bulkForm.skip_existing}
              onChange={(e) => setBulkForm((p) => ({ ...p, skip_existing: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Tự động bỏ qua các số phòng đã tồn tại trong khu trọ</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setBulkModalOpen(false)} disabled={bulkSaving}>
              Hủy
            </Button>
            <Button type="submit" disabled={bulkSaving}>
              {bulkSaving ? "Đang tạo..." : "Tạo phòng hàng loạt"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Room Detail Modal */}
      <Modal
        open={Boolean(detailRoom)}
        title={detailRoom ? `Chi tiết phòng ${detailRoom.room_number}` : ""}
        description={
          detailRoom
            ? `${detailRoom.property_name ?? ""} — Tầng ${detailRoom.floor} · ${detailRoom.area_sqm} m²`
            : undefined
        }
        size="xl"
        onClose={() => setDetailRoom(null)}
        footer={
          detailRoom ? (
            <>
              <Button
                variant="outline"
                size="sm"
                className="text-rose-600 hover:bg-rose-50"
                onClick={() => setDeleteRoomConfirm(detailRoom)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xóa phòng</span>
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const target = detailRoom;
                  setDetailRoom(null);
                  openEditRoomModal(target);
                }}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chỉnh sửa phòng</span>
              </Button>
            </>
          ) : null
        }
      >
        {detailRoom ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-slate-50/70 p-4">
              <div>
                <p className="text-xs text-muted-foreground">Giá thuê niêm yết</p>
                <p className="text-lg font-bold text-indigo-700">
                  <CurrencyDisplay amount={detailRoom.base_rent} /> /tháng
                </p>
              </div>
              <StatusBadge status={detailRoom.status} />
            </div>

            {/* Tenant & Contract */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">Khách thuê & Hợp đồng hiện tại</h3>
              {detailRoom.current_contract && detailRoom.current_tenant ? (
                <div className="grid gap-3 rounded-lg border border-border p-4 text-xs sm:grid-cols-2">
                  <div>
                    <p className="text-muted-foreground">Khách đại diện</p>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {detailRoom.current_tenant.full_name}
                    </p>
                    <p className="text-muted-foreground">
                      {detailRoom.current_tenant.phone ?? detailRoom.current_tenant.email} · CCCD{" "}
                      {detailRoom.current_tenant.id_card_number}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">
                      Hợp đồng{" "}
                      <code className="font-mono text-foreground">
                        {detailRoom.current_contract.contract_code}
                      </code>
                    </p>
                    <p className="mt-1 font-medium text-foreground">
                      {detailRoom.current_contract.start_date} đến{" "}
                      {detailRoom.current_contract.end_date}
                    </p>
                    <p className="text-muted-foreground">
                      Tiền cọc:{" "}
                      <CurrencyDisplay amount={detailRoom.current_contract.deposit_amount} />
                    </p>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                  Phòng hiện chưa có hợp đồng thuê hiệu lực.
                </p>
              )}
            </div>

            {/* Room Assets */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">
                Tài sản gắn trong phòng ({detailAssets.length})
              </h3>
              {detailLoading ? (
                <p className="text-xs text-muted-foreground">Đang tải danh sách tài sản...</p>
              ) : detailAssets.length === 0 ? (
                <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                  Chưa có tài sản nào được gán cho phòng này.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {detailAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-foreground">{asset.name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {asset.code} · {asset.category}
                        </p>
                      </div>
                      <StatusBadge status={asset.condition} showDot={false} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Invoice History */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">
                Lịch sử hóa đơn gần đây ({detailInvoices.length})
              </h3>
              {detailLoading ? (
                <p className="text-xs text-muted-foreground">Đang tải lịch sử hóa đơn...</p>
              ) : detailInvoices.length === 0 ? (
                <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                  Chưa phát sinh hóa đơn nào cho phòng này.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {detailInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-foreground">Tháng {inv.month}</span>
                        <span className="ml-2 font-mono text-muted-foreground">
                          {inv.invoice_code}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <CurrencyDisplay amount={inv.total_amount} />
                        <StatusBadge status={inv.status} showDot={false} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Confirm Delete Property */}
      <ConfirmDialog
        open={Boolean(deletePropConfirm)}
        title="Xác nhận xóa khu trọ"
        description={`Bạn có chắc chắn muốn xóa khu trọ "${deletePropConfirm?.name ?? ""}"? Thao tác này chỉ thực hiện được khi khu trọ chưa phát sinh hợp đồng hoặc hóa đơn lịch sử.`}
        confirmText="Xóa khu trọ"
        variant="danger"
        isLoading={propDeleting}
        onConfirm={handleDeleteProperty}
        onCancel={() => setDeletePropConfirm(null)}
      />

      {/* Confirm Delete Room */}
      <ConfirmDialog
        open={Boolean(deleteRoomConfirm)}
        title={`Xác nhận xóa phòng ${deleteRoomConfirm?.room_number ?? ""}`}
        description="Phòng chỉ có thể xóa khi chưa từng phát sinh hợp đồng thuê hoặc hóa đơn."
        confirmText="Xóa phòng"
        variant="danger"
        isLoading={roomDeleting}
        onConfirm={handleDeleteRoom}
        onCancel={() => setDeleteRoomConfirm(null)}
      />
    </div>
  );
}
