import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  ContractItem,
  InvoiceStatus,
  TenantInvoiceItem,
  TenantInvoicesResponse,
  TenantOverview,
  TenantSubmitPaymentPayload,
  TenantTicketCreatePayload,
  TenantTicketRatePayload,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketSummaryItem,
} from "@/types/domain";

export const tenantPortalService = {
  async getOverview(): Promise<TenantOverview> {
    const { data } = await api.get<ApiResponse<TenantOverview>>("/tenant/overview");
    return data.data;
  },

  async listMyContracts(params?: {
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<ContractItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<ContractItem>>>("/tenant/contracts", {
      params,
    });
    return data.data;
  },

  async getMyContract(contractId: number): Promise<ContractItem> {
    const { data } = await api.get<ApiResponse<ContractItem>>(`/tenant/contracts/${contractId}`);
    return data.data;
  },

  async listMyInvoices(params?: {
    month?: string;
    status?: InvoiceStatus;
    page?: number;
    page_size?: number;
  }): Promise<TenantInvoicesResponse> {
    const { data } = await api.get<ApiResponse<TenantInvoicesResponse>>("/tenant/invoices", {
      params,
    });
    return data.data;
  },

  async submitPayment(
    invoiceId: number,
    payload: TenantSubmitPaymentPayload,
  ): Promise<TenantInvoiceItem> {
    const { data } = await api.post<ApiResponse<TenantInvoiceItem>>(
      `/tenant/invoices/${invoiceId}/submit-payment`,
      payload,
    );
    return data.data;
  },

  async listMyTickets(params?: {
    status?: TicketStatus;
    priority?: TicketPriority;
    category?: TicketCategory;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<TicketSummaryItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<TicketSummaryItem>>>("/tickets", {
      params,
    });
    return data.data;
  },

  async createTicket(payload: TenantTicketCreatePayload): Promise<TicketSummaryItem> {
    const { data } = await api.post<ApiResponse<TicketSummaryItem>>("/tickets", payload);
    return data.data;
  },

  async rateTicket(
    ticketId: number,
    payload: TenantTicketRatePayload,
  ): Promise<TicketSummaryItem> {
    const { data } = await api.post<ApiResponse<TicketSummaryItem>>(
      `/tickets/${ticketId}/rate`,
      payload,
    );
    return data.data;
  },
};
