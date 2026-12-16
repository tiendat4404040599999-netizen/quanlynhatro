export interface HealthStatusData {
  status: "healthy" | "degraded";
  service: string;
  version: string;
  environment: string;
  database: "connected" | "disconnected";
  database_dialect: string;
  timestamp: string;
}
