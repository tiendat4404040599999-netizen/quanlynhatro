import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type { RoomBulkPayload, RoomBulkResult, RoomItem, RoomPayload, RoomStatus } from "@/types/domain";

export const roomService = {
  async listRooms(params?: {
    property_id?: number;
    floor?: number;
    status?: RoomStatus;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<RoomItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<RoomItem>>>("/rooms", { params });
    return data.data;
  },

  async getRoom(roomId: number): Promise<RoomItem> {
    const { data } = await api.get<ApiResponse<RoomItem>>(`/rooms/${roomId}`);
    return data.data;
  },

  async createRoom(payload: RoomPayload & { property_id: number }): Promise<RoomItem> {
    const { data } = await api.post<ApiResponse<RoomItem>>("/rooms", payload);
    return data.data;
  },

  async bulkCreateRooms(payload: RoomBulkPayload): Promise<RoomBulkResult> {
    const { data } = await api.post<ApiResponse<RoomBulkResult>>("/rooms/bulk", payload);
    return data.data;
  },

  async updateRoom(roomId: number, payload: Partial<RoomPayload>): Promise<RoomItem> {
    const { data } = await api.put<ApiResponse<RoomItem>>(`/rooms/${roomId}`, payload);
    return data.data;
  },

  async deleteRoom(roomId: number): Promise<void> {
    await api.delete(`/rooms/${roomId}`);
  },
};
