import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

import type { AccessTokenResponse, ApiErrorResponse, ApiResponse, UserProfile } from "@/types/api";

export const API_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:8000/api/v1";

export const BACKEND_DOCS_URL =
  import.meta.env.VITE_BACKEND_DOCS_URL || "http://localhost:8000/docs";

export const BACKEND_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, "");

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) {
    return "";
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  const normalized = url.startsWith("/") ? url : `/${url}`;
  return `${BACKEND_ORIGIN}${normalized}`;
}

const ACCESS_TOKEN_KEY = "smartrent_access_token";
const REFRESH_TOKEN_KEY = "smartrent_refresh_token";
const USER_STORAGE_KEY = "smartrent_user";
const SELECTED_PROPERTY_KEY = "smartrent_selected_property_id";

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens(accessToken: string, refreshToken?: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken !== undefined) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function getStoredUser(): UserProfile | null {
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export function setStoredUser(user: UserProfile): void {
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function getStoredSelectedPropertyId(): number | null {
  const raw = localStorage.getItem(SELECTED_PROPERTY_KEY);
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function setStoredSelectedPropertyId(propertyId: number | null): void {
  if (propertyId === null) {
    localStorage.removeItem(SELECTED_PROPERTY_KEY);
  } else {
    localStorage.setItem(SELECTED_PROPERTY_KEY, String(propertyId));
  }
}

export function clearAuthStorage(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  localStorage.removeItem(SELECTED_PROPERTY_KEY);
}

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

export const api = axios.create({
  baseURL: API_URL,
  timeout: 12000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

async function performTokenRefresh(): Promise<string> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    throw new Error("Không có refresh token");
  }

  const response = await axios.post<ApiResponse<AccessTokenResponse>>(
    `${API_URL}/auth/refresh`,
    { refresh_token: refreshToken },
    {
      timeout: 8000,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    },
  );

  const newAccessToken = response.data.data.access_token;
  setTokens(newAccessToken);
  return newAccessToken;
}

function handleAuthFailure(): void {
  clearAuthStorage();
  window.dispatchEvent(new Event("smartrent:auth-expired"));
  if (window.location.pathname !== "/login") {
    window.history.replaceState(null, "", "/login");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url ?? "";

    const isAuthEndpoint =
      requestUrl.includes("/auth/login") || requestUrl.includes("/auth/refresh");

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;

      try {
        if (!refreshPromise) {
          refreshPromise = performTokenRefresh().finally(() => {
            refreshPromise = null;
          });
        }
        const freshToken = await refreshPromise;
        originalRequest.headers.Authorization = `Bearer ${freshToken}`;
        return api(originalRequest);
      } catch {
        handleAuthFailure();
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  },
);

export function extractApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const payload = err.response?.data as Partial<ApiErrorResponse> | undefined;
    if (payload?.error?.message) {
      return payload.error.message;
    }
    if (err.code === "ECONNABORTED") {
      return "Hết thời gian chờ phản hồi từ máy chủ Backend.";
    }
    if (!err.response) {
      return "Không thể kết nối tới máy chủ Backend. Vui lòng kiểm tra dịch vụ FastAPI đang chạy tại cổng 8000.";
    }
    return `Máy chủ trả về lỗi HTTP ${err.response.status}.`;
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return "Đã xảy ra lỗi không xác định khi gọi API.";
}
