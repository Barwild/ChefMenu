"""FastAPI application entrypoint for ChefMenu Ireland."""
from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

# Allow running from repository root (e.g. `uvicorn backend.main:app`) or from `backend/`
_BACKEND_DIR = Path(__file__).resolve().parent
_ROOT_DIR = _BACKEND_DIR.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import API_VERSION, router as api_v1_router

app = FastAPI(
    title="ChefMenu Ireland API",
    description=(
        "Planificador inteligente de dietas, recetas y listas de la compra "
        "con precios de supermercados de Irlanda (Tesco, Dunnes Stores, SuperValu, Aldi y Lidl)."
    ),
    version=API_VERSION,
)

_raw_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
_cors_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()] or ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials="*" not in _cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_v1_router)


def _find_web_dist() -> Path | None:
    for candidate in (_ROOT_DIR / "public", _ROOT_DIR / "mobile" / "dist"):
        if (candidate / "index.html").is_file():
            return candidate
    return None


_WEB_DIST = _find_web_dist()

if _WEB_DIST is not None:
    if (_WEB_DIST / "_expo").is_dir():
        app.mount("/_expo", StaticFiles(directory=str(_WEB_DIST / "_expo")), name="expo_static")
    if (_WEB_DIST / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=str(_WEB_DIST / "assets")), name="expo_assets")


@app.get("/manifest.json", include_in_schema=False)
def manifest() -> Any:
    web_dist = _find_web_dist()
    if web_dist is not None and (web_dist / "manifest.json").is_file():
        return FileResponse(str(web_dist / "manifest.json"), media_type="application/manifest+json")
    return JSONResponse({"detail": "Not Found"}, status_code=404)


@app.get("/icon-192.png", include_in_schema=False)
def icon_192() -> Any:
    web_dist = _find_web_dist()
    if web_dist is not None and (web_dist / "icon-192.png").is_file():
        return FileResponse(str(web_dist / "icon-192.png"), media_type="image/png")
    return JSONResponse({"detail": "Not Found"}, status_code=404)


@app.get("/icon-512.png", include_in_schema=False)
def icon_512() -> Any:
    web_dist = _find_web_dist()
    if web_dist is not None and (web_dist / "icon-512.png").is_file():
        return FileResponse(str(web_dist / "icon-512.png"), media_type="image/png")
    return JSONResponse({"detail": "Not Found"}, status_code=404)


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Any:
    web_dist = _find_web_dist()
    if web_dist is not None and (web_dist / "favicon.ico").is_file():
        return FileResponse(str(web_dist / "favicon.ico"), media_type="image/x-icon")
    return JSONResponse({"detail": "Not Found"}, status_code=404)


@app.get("/index.html", include_in_schema=False)
@app.get("/", tags=["Root"])
def root() -> Any:
    web_dist = _find_web_dist()
    if web_dist is not None and (web_dist / "index.html").is_file():
        return FileResponse(
            str(web_dist / "index.html"),
            media_type="text/html",
            headers={
                "Cache-Control": "no-cache, no-store, must-revalidate",
                "Pragma": "no-cache",
                "Expires": "0",
            },
        )
    return {
        "service": "ChefMenu Ireland API",
        "version": API_VERSION,
        "health": "/api/v1/health",
        "docs": "/docs",
    }
