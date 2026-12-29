from typing import Literal

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.config import get_settings
from app.db import check_database_connectivity

router = APIRouter(prefix="/health", tags=["health"])


class LiveResponse(BaseModel):
    status: Literal["alive"]


class ReadyResponse(BaseModel):
    status: Literal["ready", "degraded"]
    provider: Literal["mock", "groq", "ollama"]
    zero_cost_mode: bool


@router.get("/live", response_model=LiveResponse)
def liveness() -> LiveResponse:
    return LiveResponse(status="alive")


@router.get("/ready", response_model=ReadyResponse)
def readiness() -> ReadyResponse | JSONResponse:
    settings = get_settings()
    database_ready = check_database_connectivity()
    provider_ready = settings.llm_provider == "mock"
    response = ReadyResponse(
        status="ready" if provider_ready and database_ready else "degraded",
        provider=settings.llm_provider,
        zero_cost_mode=settings.zero_cost_mode,
    )
    if response.status == "degraded":
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=response.model_dump(),
        )
    return response
