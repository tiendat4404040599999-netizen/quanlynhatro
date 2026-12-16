from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthStatusData(BaseModel):
    """Payload describing runtime health and database connectivity."""

    status: Literal["healthy", "degraded"]
    service: str
    version: str
    environment: str
    database: Literal["connected", "disconnected"]
    database_dialect: str
    timestamp: datetime
