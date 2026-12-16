import { api } from "@/services/api";
import type { ApiResponse, PaginatedData } from "@/types/api";
import type { ExpenseCategory, ExpenseItem, ExpensePayload } from "@/types/domain";

export const expenseService = {
  async listExpenses(params?: {
    property_id?: number;
    month?: string;
    category?: ExpenseCategory;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedData<ExpenseItem>> {
    const { data } = await api.get<ApiResponse<PaginatedData<ExpenseItem>>>("/expenses", {
      params,
    });
    return data.data;
  },

  async createExpense(payload: ExpensePayload): Promise<ExpenseItem> {
    const { data } = await api.post<ApiResponse<ExpenseItem>>("/expenses", payload);
    return data.data;
  },

  async updateExpense(
    expenseId: number,
    payload: Partial<Omit<ExpensePayload, "property_id">> & { clear_room?: boolean },
  ): Promise<ExpenseItem> {
    const { data } = await api.put<ApiResponse<ExpenseItem>>(`/expenses/${expenseId}`, payload);
    return data.data;
  },

  async deleteExpense(expenseId: number): Promise<void> {
    await api.delete(`/expenses/${expenseId}`);
  },
};
