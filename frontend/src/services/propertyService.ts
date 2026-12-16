import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type { PropertyPayload, PropertySummary } from "@/types/domain";

export const propertyService = {
  async listProperties(params?: {
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<PropertySummary>> {
    const { data } = await api.get<ApiResponse<PaginatedData<PropertySummary>>>("/properties", {
      params,
    });
    return data.data;
  },

  async getProperty(propertyId: number): Promise<PropertySummary> {
    const { data } = await api.get<ApiResponse<PropertySummary>>(`/properties/${propertyId}`);
    return data.data;
  },

  async createProperty(payload: PropertyPayload): Promise<PropertySummary> {
    const { data } = await api.post<ApiResponse<PropertySummary>>("/properties", payload);
    return data.data;
  },

  async updateProperty(
    propertyId: number,
    payload: Partial<PropertyPayload>,
  ): Promise<PropertySummary> {
    const { data } = await api.put<ApiResponse<PropertySummary>>(
      `/properties/${propertyId}`,
      payload,
    );
    return data.data;
  },

  async deleteProperty(propertyId: number): Promise<void> {
    await api.delete(`/properties/${propertyId}`);
  },
};
