import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  AssetCategory,
  AssetCondition,
  AssetConditionPayload,
  AssetItem,
  AssetPayload,
  AssetTransferPayload,
} from "@/types/domain";

export const assetService = {
  async listAssets(params?: {
    property_id?: number;
    room_id?: number;
    shared_only?: boolean;
    category?: AssetCategory;
    condition?: AssetCondition;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<AssetItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<AssetItem>>>("/assets", { params });
    return data.data;
  },

  async createAsset(payload: AssetPayload): Promise<AssetItem> {
    const { data } = await api.post<ApiResponse<AssetItem>>("/assets", payload);
    return data.data;
  },

  async updateAsset(
    assetId: number,
    payload: Partial<Omit<AssetPayload, "property_id">> & { clear_room?: boolean },
  ): Promise<AssetItem> {
    const { data } = await api.put<ApiResponse<AssetItem>>(`/assets/${assetId}`, payload);
    return data.data;
  },

  async transferAsset(assetId: number, payload: AssetTransferPayload): Promise<AssetItem> {
    const { data } = await api.patch<ApiResponse<AssetItem>>(
      `/assets/${assetId}/transfer`,
      payload,
    );
    return data.data;
  },

  async updateAssetCondition(assetId: number, payload: AssetConditionPayload): Promise<AssetItem> {
    const { data } = await api.patch<ApiResponse<AssetItem>>(
      `/assets/${assetId}/condition`,
      payload,
    );
    return data.data;
  },

  async deleteAsset(assetId: number): Promise<void> {
    await api.delete(`/assets/${assetId}`);
  },
};
