import { useCallback, useEffect, useRef, useState } from "react";

import { extractApiErrorMessage } from "@/services/apiClient";
import { healthService } from "@/services/healthService";
import type { HealthStatusData } from "@/types/health";

export type AsyncUiState = "loading" | "success" | "error";

interface HealthCheckState {
  status: AsyncUiState;
  data: HealthStatusData | null;
  serverMessage: string | null;
  latencyMs: number | null;
  errorMessage: string | null;
  lastCheckedAt: string | null;
  refetch: () => Promise<void>;
}

export function useHealthCheck(): HealthCheckState {
  const [status, setStatus] = useState<AsyncUiState>("loading");
  const [data, setData] = useState<HealthStatusData | null>(null);
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const checkHealth = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setStatus("loading");
    setErrorMessage(null);

    try {
      const result = await healthService.getHealth();
      setData(result.response.data);
      setServerMessage(result.response.message);
      setLatencyMs(result.latencyMs);
      setLastCheckedAt(new Date().toISOString());
      setStatus("success");
    } catch (err: unknown) {
      setData(null);
      setServerMessage(null);
      setLatencyMs(null);
      setErrorMessage(extractApiErrorMessage(err));
      setLastCheckedAt(new Date().toISOString());
      setStatus("error");
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  return {
    status,
    data,
    serverMessage,
    latencyMs,
    errorMessage,
    lastCheckedAt,
    refetch: checkHealth,
  };
}
