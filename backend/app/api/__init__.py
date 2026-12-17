"""The web routes, one file for each part of Nnwom."""

from fastapi import APIRouter, Depends

from app.core.security import require_operator


def operator_router() -> APIRouter:
    """Routes that only the laptop itself may use."""
    return APIRouter(prefix="/api", dependencies=[Depends(require_operator)])
