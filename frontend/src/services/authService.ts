import { api } from "@/services/api";
import type { ApiResponse, TokenResponse, UserProfile } from "@/types/api";

export const authService = {
  async login(email: string, password: string): Promise<TokenResponse> {
    const { data } = await api.post<ApiResponse<TokenResponse>>("/auth/login", {
      email,
      password,
    });
    return data.data;
  },

  async logout(refreshToken: string | null): Promise<void> {
    await api.post("/auth/logout", {
      refresh_token: refreshToken || null,
    });
  },

  async getMe(): Promise<UserProfile> {
    const { data } = await api.get<ApiResponse<UserProfile>>("/auth/me");
    return data.data;
  },

  async updateProfile(payload: {
    full_name?: string;
    phone?: string | null;
    avatar_url?: string | null;
  }): Promise<UserProfile> {
    const { data } = await api.put<ApiResponse<UserProfile>>("/auth/me/profile", payload);
    return data.data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await api.put("/auth/me/password", {
      current_password: currentPassword,
      new_password: newPassword,
    });
  },
};
