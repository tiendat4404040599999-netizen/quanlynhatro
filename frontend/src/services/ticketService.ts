import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  TicketAdminUpdatePayload,
  TicketAdminUpdateResult,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketSummaryItem,
} from "@/types/domain";

export const ticketService = {
  async listTickets(params?: {
    property_id?: number;
    status?: TicketStatus;
    priority?: TicketPriority;
    category?: TicketCategory;
    assigned_to?: number;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<TicketSummaryItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<TicketSummaryItem>>>("/tickets", {
      params,
    });
    return data.data;
  },

  async updateTicket(
    ticketId: number,
    payload: TicketAdminUpdatePayload,
  ): Promise<TicketAdminUpdateResult> {
    const { data } = await api.patch<ApiResponse<TicketAdminUpdateResult>>(
      `/tickets/${ticketId}`,
      payload,
    );
    return data.data;
  },
};
