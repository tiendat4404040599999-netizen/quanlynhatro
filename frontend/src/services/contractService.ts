import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  ContractCreatePayload,
  ContractItem,
  ContractRenewPayload,
  ContractStatus,
  ContractTerminatePayload,
  ContractTerminationSettlement,
} from "@/types/domain";

export const contractService = {
  async listContracts(params?: {
    property_id?: number;
    room_id?: number;
    tenant_id?: number;
    status?: ContractStatus;
    expiring_within_days?: number;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<ContractItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<ContractItem>>>("/contracts", {
      params,
    });
    return data.data;
  },

  async getContract(contractId: number): Promise<ContractItem> {
    const { data } = await api.get<ApiResponse<ContractItem>>(`/contracts/${contractId}`);
    return data.data;
  },

  async createContract(payload: ContractCreatePayload): Promise<ContractItem> {
    const { data } = await api.post<ApiResponse<ContractItem>>("/contracts", payload);
    return data.data;
  },

  async renewContract(contractId: number, payload: ContractRenewPayload): Promise<ContractItem> {
    const { data } = await api.post<ApiResponse<ContractItem>>(
      `/contracts/${contractId}/renew`,
      payload,
    );
    return data.data;
  },

  async terminateContract(
    contractId: number,
    payload: ContractTerminatePayload,
  ): Promise<ContractTerminationSettlement> {
    const { data } = await api.post<ApiResponse<ContractTerminationSettlement>>(
      `/contracts/${contractId}/terminate`,
      payload,
    );
    return data.data;
  },
};
