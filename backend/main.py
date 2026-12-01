"""FastAPI application entrypoint for ChefMenu Ireland."""
from __future__ import annotations

import sys
from pathlib import Path

# Allow running from repository root (e.g. `uvicorn backend.main:app`) or from `backend/`
_BACKEND_DIR = Path(__file__).resolve().parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import API_VERSION, router as api_v1_router

app = FastAPI(
    title="ChefMenu Ireland API",
    description=(
        "Planificador inteligente de dietas, recetas y listas de la compra "
        "con precios de supermercados de Irlanda (Tesco, Dunnes Stores, SuperValu, Aldi y Lidl)."
    ),
    version=API_VERSION,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_v1_router)


@app.get("/", tags=["Root"])
def root() -> dict[str, str]:
    return {
        "service": "ChefMenu Ireland API",
        "version": API_VERSION,
        "health": "/api/v1/health",
        "docs": "/docs",
    }
