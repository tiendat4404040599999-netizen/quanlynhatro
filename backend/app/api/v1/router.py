from fastapi import APIRouter

from app.api.v1 import (
    assets,
    audit_logs,
    auth,
    contracts,
    expenses,
    health,
    invoices,
    notifications,
    properties,
    reports,
    rooms,
    staff,
    tenant_portal,
    tenants,
    tickets,
    uploads,
    utilities,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["System Health"])
api_router.include_router(auth.router)
api_router.include_router(properties.router)
api_router.include_router(rooms.router)
api_router.include_router(staff.router)
api_router.include_router(audit_logs.router)
api_router.include_router(assets.router)
api_router.include_router(uploads.router)
api_router.include_router(tenants.router)
api_router.include_router(contracts.router)
api_router.include_router(utilities.router)
api_router.include_router(invoices.router)
api_router.include_router(expenses.router)
api_router.include_router(reports.router)
api_router.include_router(tenant_portal.router)
api_router.include_router(tickets.router)
api_router.include_router(notifications.router)
