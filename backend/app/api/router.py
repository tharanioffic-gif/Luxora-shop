from fastapi import APIRouter

from app.api.routes import (
    admin,
    ai,
    auth,
    cart,
    catalog,
    collections,
    community,
    loyalty,
    notifications,
    orders,
    payments,
    reviews,
    users,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(catalog.router)
api_router.include_router(cart.router)
api_router.include_router(orders.router)
api_router.include_router(payments.router)
api_router.include_router(ai.router)
api_router.include_router(reviews.router)
api_router.include_router(loyalty.router)
api_router.include_router(collections.router)
api_router.include_router(community.router)
api_router.include_router(notifications.router)
api_router.include_router(admin.router)
