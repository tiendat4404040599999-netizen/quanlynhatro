import { api } from "@/services/api";
import type { ApiResponse } from "@/types/api";
import type { DashboardReport, TenantOverview } from "@/types/domain";

export const dashboardService = {
  async getAdminDashboard(propertyId?: number | null, month?: string): Promise<DashboardReport> {
    const params: Record<string, string | number> = {};
    if (propertyId !== null && propertyId !== undefined) {
      params.property_id = propertyId;
    }
    if (month) {
      params.month = month;
    }
    const { data } = await api.get<ApiResponse<DashboardReport>>("/reports/dashboard", {
      params,
    });
    return data.data;
  },

  async getTenantOverview(): Promise<TenantOverview> {
    const { data } = await api.get<ApiResponse<TenantOverview>>("/tenant/overview");
    return data.data;
  },
};
