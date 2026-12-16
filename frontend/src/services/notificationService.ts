import { api } from "@/services/api";
import type { ApiResponse } from "@/types/api";
import type { NotificationItem, NotificationListData, NotificationType } from "@/types/domain";

export const notificationService = {
  async listNotifications(params?: {
    is_read?: boolean;
    type?: NotificationType;
    page?: number;
    page_size?: number;
  }): Promise<NotificationListData> {
    const { data } = await api.get<ApiResponse<NotificationListData>>("/notifications", {
      params,
    });
    return data.data;
  },

  async markRead(notificationId: number): Promise<NotificationItem> {
    const { data } = await api.patch<ApiResponse<NotificationItem>>(
      `/notifications/${notificationId}/read`,
    );
    return data.data;
  },

  async markAllRead(): Promise<number> {
    const { data } = await api.patch<ApiResponse<{ updated_count: number }>>(
      "/notifications/read-all",
    );
    return data.data.updated_count;
  },
};
