import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  UtilityBulkPayload,
  UtilityPreviousSuggestion,
  UtilityReadingItem,
} from "@/types/domain";

export const utilityService = {
  async listUtilities(params?: {
    property_id?: number;
    room_id?: number;
    month?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<UtilityReadingItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<UtilityReadingItem>>>("/utilities", {
      params,
    });
    return data.data;
  },

  async getPreviousSuggestions(
    propertyId: number,
    month: string,
  ): Promise<UtilityPreviousSuggestion[]> {
    const { data } = await api.get<ApiResponse<UtilityPreviousSuggestion[]>>(
      "/utilities/suggestions",
      {
        params: { property_id: propertyId, month },
      },
    );
    return data.data;
  },

  async bulkRecordUtilities(payload: UtilityBulkPayload): Promise<UtilityReadingItem[]> {
    const { data } = await api.post<ApiResponse<UtilityReadingItem[]>>("/utilities/bulk", payload);
    return data.data;
  },
};
