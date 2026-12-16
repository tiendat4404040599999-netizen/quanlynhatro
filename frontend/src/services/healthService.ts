import { apiClient } from "@/services/apiClient";
import type { ApiResponse } from "@/types/api";
import type { HealthStatusData } from "@/types/health";

export interface HealthCheckResult {
  response: ApiResponse<HealthStatusData>;
  latencyMs: number;
}

export const healthService = {
  async getHealth(): Promise<HealthCheckResult> {
    const startedAt = performance.now();
    const { data } = await apiClient.get<ApiResponse<HealthStatusData>>("/health");
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    return { response: data, latencyMs };
  },
};
