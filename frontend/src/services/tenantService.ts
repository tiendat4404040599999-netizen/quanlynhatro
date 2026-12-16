import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  TemporaryResidenceStatus,
  TenantCreatePayload,
  TenantCreateResult,
  TenantItem,
  TenantUpdatePayload,
} from "@/types/domain";

export const tenantService = {
  async listTenants(params?: {
    property_id?: number;
    temporary_residence_status?: TemporaryResidenceStatus;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<TenantItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<TenantItem>>>("/tenants", { params });
    return data.data;
  },

  async createTenant(payload: TenantCreatePayload): Promise<TenantCreateResult> {
    const { data } = await api.post<ApiResponse<TenantCreateResult>>("/tenants", payload);
    return data.data;
  },

  async updateTenant(tenantId: number, payload: TenantUpdatePayload): Promise<TenantItem> {
    const { data } = await api.put<ApiResponse<TenantItem>>(`/tenants/${tenantId}`, payload);
    return data.data;
  },

  async deleteTenant(tenantId: number): Promise<void> {
    await api.delete(`/tenants/${tenantId}`);
  },
};
