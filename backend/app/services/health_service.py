import logging
from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.schemas.health import HealthStatusData

logger = logging.getLogger("smartrent.health")


def check_system_health(db: Session) -> HealthStatusData:
    """Verify database connectivity and return current service telemetry."""
    db_connected = False
    try:
        db.execute(text("SELECT 1"))
        db_connected = True
    except SQLAlchemyError as exc:
        logger.error("Database health check failed: %s", exc)

    return HealthStatusData(
        status="healthy" if db_connected else "degraded",
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        database="connected" if db_connected else "disconnected",
        database_dialect=settings.database_dialect,
        timestamp=datetime.now(timezone.utc),
    )
