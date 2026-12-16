import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  AuditLogItem,
  StaffAssignmentInput,
  StaffCreatePayload,
  StaffItem,
  StaffUpdatePayload,
} from "@/types/domain";

export const staffService = {
  async listStaff(params?: {
    property_id?: number;
    is_active?: boolean;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<StaffItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<StaffItem>>>("/staff", { params });
    return data.data;
  },

  async createStaff(payload: StaffCreatePayload): Promise<StaffItem> {
    const { data } = await api.post<ApiResponse<StaffItem>>("/staff", payload);
    return data.data;
  },

  async updateStaff(staffId: number, payload: StaffUpdatePayload): Promise<StaffItem> {
    const { data } = await api.put<ApiResponse<StaffItem>>(`/staff/${staffId}`, payload);
    return data.data;
  },

  async updateStaffAssignments(
    staffId: number,
    assignments: StaffAssignmentInput[],
  ): Promise<StaffItem> {
    const { data } = await api.put<ApiResponse<StaffItem>>(`/staff/${staffId}/assignments`, {
      assignments,
    });
    return data.data;
  },

  async updateStaffStatus(staffId: number, isActive: boolean): Promise<StaffItem> {
    const { data } = await api.patch<ApiResponse<StaffItem>>(`/staff/${staffId}/status`, {
      is_active: isActive,
    });
    return data.data;
  },

  async listAuditLogs(params?: {
    user_id?: number;
    action?: string;
    entity_type?: string;
    from_date?: string;
    to_date?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<AuditLogItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<AuditLogItem>>>("/audit-logs", {
      params,
    });
    return data.data;
  },
};
