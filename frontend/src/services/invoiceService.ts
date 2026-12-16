import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type {
  InvoiceConfirmPaymentPayload,
  InvoiceGeneratePayload,
  InvoiceGenerateResult,
  InvoiceItem,
  InvoiceStatus,
} from "@/types/domain";

export const invoiceService = {
  async listInvoices(params?: {
    property_id?: number;
    room_id?: number;
    tenant_id?: number;
    month?: string;
    status?: InvoiceStatus;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<InvoiceItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<InvoiceItem>>>("/invoices", {
      params,
    });
    return data.data;
  },

  async generateInvoices(payload: InvoiceGeneratePayload): Promise<InvoiceGenerateResult> {
    const { data } = await api.post<ApiResponse<InvoiceGenerateResult>>(
      "/invoices/generate",
      payload,
    );
    return data.data;
  },

  async confirmPayment(
    invoiceId: number,
    payload: InvoiceConfirmPaymentPayload,
  ): Promise<InvoiceItem> {
    const { data } = await api.post<ApiResponse<InvoiceItem>>(
      `/invoices/${invoiceId}/confirm-payment`,
      payload,
    );
    return data.data;
  },
};
