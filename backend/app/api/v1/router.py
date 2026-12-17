from fastapi import APIRouter
from app.api.v1 import (
    alerts,
    analytics,
    audit,
    auth,
    cases,
    customers,
    entities,
    events,
    models,
    rules,
    simulator,
    support,
    transactions,
    users,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(transactions.router)
api_router.include_router(customers.router)
api_router.include_router(rules.router)
api_router.include_router(alerts.router)
api_router.include_router(cases.router)
api_router.include_router(entities.router)
api_router.include_router(analytics.router)
api_router.include_router(simulator.router)
api_router.include_router(models.router)
api_router.include_router(audit.router)
api_router.include_router(support.router)
api_router.include_router(events.router)
