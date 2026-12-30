"""FastAPI v1 routes for ChefMenu Ireland."""
from __future__ import annotations

import hmac
import os
import re
from typing import Any, Optional

from fastapi import APIRouter, Body, Header, HTTPException, Query
from starlette.concurrency import run_in_threadpool

from app.planner.ai_enhancer import enhance_plan_with_ai
from app.planner.optimizer import get_planner_service
from app.prices.service import get_price_service
from app.schemas import (
    AppAccessAdminConfig,
    AppAccessAdminUpdate,
    AppAccessVerifyRequest,
    AppAccessVerifyResponse,
    ChecklistState,
    CountryCode,
    CountryInfo,
    HealthResponse,
    IngredientMeta,
    NewWeekRequest,
    PlanRequest,
    PlanResponse,
    RefreshReport,
    RefreshRequest,
    RuntimeSettings,
    StoreId,
    StoreInfo,
    StoreProductPrice,
    SubstituteIngredientRequest,
    SubstituteOption,
    SwapBetweenDaysRequest,
    SwapMealRequest,
    SwitchStoreRequest,
    UpdateAiSettingsRequest,
    UpdateSettingsRequest,
)

API_VERSION = "1.0.0"

router = APIRouter(prefix="/api/v1", tags=["ChefMenu Ireland"])


def _planner():
    price_service = get_price_service()
    planner = get_planner_service(price_service)
    planner.price_service = price_service
    return planner


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    price_service = get_price_service()
    planner = _planner()
    meta = price_service.get_health_meta()
    llm = planner.store.get_llm_settings()
    ai_enabled = llm["llm_provider"] in ("gemini", "openai") and bool(llm["llm_api_key"])
    return HealthResponse(
        status="ok",
        version=API_VERSION,
        stores=meta["stores"],
        price_source_mode=meta["price_source_mode"],
        ai_enhancer_enabled=ai_enabled,
        last_price_refresh=meta.get("last_price_refresh"),
    )


@router.get("/countries", response_model=list[CountryInfo])
def list_countries() -> list[CountryInfo]:
    return get_price_service().get_countries()


@router.get("/stores", response_model=list[StoreInfo])
def list_stores(
    country: Optional[CountryCode] = Query(
        default=None, description="ISO country code (IE, ES, GB, PT, FR, DE, IT)"
    ),
) -> list[StoreInfo]:
    try:
        return get_price_service().get_stores(country=country)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/prices", response_model=list[StoreProductPrice])
def list_prices(
    country: Optional[CountryCode] = Query(
        default=None, description="ISO country code (IE, ES, GB, PT, FR, DE, IT)"
    ),
    store: Optional[StoreId] = Query(default=None, description="Supermarket ID"),
    q: Optional[str] = Query(default=None, description="Search query in ES or EN"),
    category: Optional[str] = Query(default=None, description="Aisle/category ID or name"),
) -> list[StoreProductPrice]:
    try:
        ps = get_price_service()
        if store:
            ps.ensure_store_fresh(store)
        return ps.get_all_prices(
            store_id=store,
            query=q,
            category=category,
            country=country,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


_SAFE_PLAN_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _is_english(accept_language: Optional[str]) -> bool:
    return isinstance(accept_language, str) and accept_language.strip().lower().startswith("en")


def _localize_error_detail(detail: str, en: bool) -> str:
    if not en:
        return detail
    if detail.startswith("Plan '") and detail.endswith("' no encontrado"):
        pid = detail[len("Plan '"):-len("' no encontrado")]
        return f"Plan '{pid}' not found"
    replacements = (
        ("No hay recetas disponibles", "No recipes available for the selected filters"),
        ("Identificador de plan no válido.", "Invalid plan ID."),
        ("Supermercado no válido", "Invalid supermarket"),
        ("Ingrediente no encontrado", "Ingredient not found"),
        ("No hay sustitutos disponibles", "No substitutes available"),
    )
    for es_prefix, en_msg in replacements:
        if es_prefix in detail:
            return en_msg
    return detail


def _validate_plan_id(plan_id: str, en: bool = False) -> str:
    cleaned = (plan_id or "").strip()
    if not _SAFE_PLAN_ID_RE.match(cleaned):
        raise HTTPException(
            status_code=400,
            detail="Invalid plan ID." if en else "Identificador de plan no válido.",
        )
    return cleaned


def _is_serverless_prod() -> bool:
    return (
        os.environ.get("VERCEL") == "1"
        or bool(os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))
        or os.environ.get("CHEFMENU_STRICT_AUTH") == "1"
    )


def _require_admin(
    x_admin_key: Optional[str] = None,
    authorization: Optional[str] = None,
    en: bool = False,
) -> None:
    admin_secret = os.environ.get("ADMIN_SECRET", "").strip()
    if not admin_secret:
        if _is_serverless_prod():
            raise HTTPException(
                status_code=503,
                detail=(
                    "ADMIN_SECRET is not configured on the server."
                    if en
                    else "ADMIN_SECRET no configurado en el servidor."
                ),
            )
        return
    candidate = (x_admin_key or "").strip()
    if not candidate and authorization:
        auth = authorization.strip()
        if auth.lower().startswith("bearer "):
            candidate = auth[7:].strip()
    if not candidate or not hmac.compare_digest(candidate, admin_secret):
        raise HTTPException(
            status_code=403,
            detail=(
                "Only the administrator can update prices or modify server settings."
                if en
                else "Solo el administrador puede actualizar los precios o modificar los ajustes del servidor."
            ),
        )


@router.post("/admin/verify")
def verify_admin(
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
    authorization: Optional[str] = Header(default=None),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> dict[str, bool]:
    _require_admin(
        x_admin_key=x_admin_key,
        authorization=authorization,
        en=_is_english(accept_language),
    )
    return {"authorized": True}


@router.post("/prices/refresh", response_model=RefreshReport)
def refresh_prices(
    payload: Optional[RefreshRequest] = Body(default=None),
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
    authorization: Optional[str] = Header(default=None),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> RefreshReport:
    en = _is_english(accept_language)
    _require_admin(x_admin_key=x_admin_key, authorization=authorization, en=en)
    req = payload or RefreshRequest()
    try:
        return get_price_service().refresh_prices(
            stores=list(req.stores) if req.stores else None,
            force=req.force,
            country=req.country,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.post("/cron/refresh-prices")
@router.get("/cron/refresh-prices")
def cron_refresh_prices(
    authorization: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    cron_secret = os.environ.get("CRON_SECRET", "").strip()
    if not cron_secret and _is_serverless_prod():
        raise HTTPException(status_code=503, detail="CRON_SECRET no configured")
    if cron_secret:
        expected = f"Bearer {cron_secret}"
        if not authorization or not hmac.compare_digest(authorization.strip(), expected):
            raise HTTPException(status_code=401, detail="Unauthorized cron request")

    price_service = get_price_service()
    report = price_service.refresh_prices(force=True, country="ALL")
    blob_persisted = bool(getattr(price_service.cache, "last_blob_persisted", False))
    if (
        not blob_persisted
        and getattr(price_service.cache, "blob_store", None)
        and price_service.cache.blob_store.enabled
    ):
        blob_persisted = price_service.cache.persist_snapshot_to_blob()

    return {
        "refreshed_at": report.refreshed_at,
        "results": {k: v.model_dump() for k, v in report.results.items()},
        "blob_persisted": blob_persisted,
        "schedule": "weekly_thursday_06_dublin",
    }


@router.post("/plans/generate", response_model=PlanResponse)
async def generate_plan(
    request: PlanRequest,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    planner = _planner()
    if request.preferred_store:
        await run_in_threadpool(planner.price_service.ensure_store_fresh, request.preferred_store)
    try:
        plan = await run_in_threadpool(planner.generate_plan, request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc

    if request.use_ai_recipes:
        llm = planner.store.get_llm_settings()
        enhanced = await enhance_plan_with_ai(
            plan=plan,
            provider=llm["llm_provider"],
            api_key=llm["llm_api_key"],
        )
        if enhanced.ai_enhanced:
            planner.store.save_plan(enhanced)
            plan = enhanced

    return plan


@router.get("/plans/{plan_id}", response_model=PlanResponse)
def get_plan(
    plan_id: str,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    plan = planner.store.get_plan(plan_id)
    if plan is None:
        raise HTTPException(
            status_code=404,
            detail=f"Plan '{plan_id}' not found" if en else f"Plan '{plan_id}' no encontrado",
        )
    return plan


@router.get("/plans/{plan_id}/checklist", response_model=ChecklistState)
def get_plan_checklist(
    plan_id: str,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> ChecklistState:
    plan_id = _validate_plan_id(plan_id, en=_is_english(accept_language))
    planner = _planner()
    state = planner.store.get_checklist(plan_id)
    return ChecklistState(**state)


@router.put("/plans/{plan_id}/checklist", response_model=ChecklistState)
def update_plan_checklist(
    plan_id: str,
    payload: ChecklistState,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> ChecklistState:
    plan_id = _validate_plan_id(plan_id, en=_is_english(accept_language))
    planner = _planner()
    state = planner.store.save_checklist(
        plan_id=plan_id,
        checked_ids=payload.checked_ids,
        pantry_override_ids=payload.pantry_override_ids,
    )
    return ChecklistState(**state)


@router.post("/plans/{plan_id}/switch-store", response_model=PlanResponse)
def switch_plan_store(
    plan_id: str,
    payload: SwitchStoreRequest,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    planner.price_service.ensure_store_fresh(payload.store_id)
    try:
        return planner.switch_store(plan_id=plan_id, store_id=payload.store_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=_localize_error_detail(str(exc), en)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.post("/plans/{plan_id}/swap-meal", response_model=PlanResponse)
def swap_plan_meal(
    plan_id: str,
    payload: SwapMealRequest,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    try:
        return planner.swap_meal(
            plan_id=plan_id,
            day_number=payload.day_number,
            slot=payload.slot,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=_localize_error_detail(str(exc), en)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.post("/plans/{plan_id}/swap-between-days", response_model=PlanResponse)
def swap_meals_between_days(
    plan_id: str,
    payload: SwapBetweenDaysRequest,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    try:
        return planner.swap_meals_between_days(
            plan_id=plan_id,
            day_a=payload.day_a,
            slot_a=payload.slot_a,
            day_b=payload.day_b,
            slot_b=payload.slot_b,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=_localize_error_detail(str(exc), en)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.post("/plans/{plan_id}/new-week", response_model=PlanResponse)
def generate_new_week(
    plan_id: str,
    payload: Optional[NewWeekRequest] = Body(default=None),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    try:
        return planner.generate_new_week(
            plan_id=plan_id,
            pantry_items=payload.pantry_items if payload is not None else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=_localize_error_detail(str(exc), en)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.get("/plans/{plan_id}/substitutes", response_model=list[SubstituteOption])
def get_ingredient_substitutes(
    plan_id: str,
    ingredient_id: str = Query(..., description="Canonical ingredient ID to substitute"),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> list[SubstituteOption]:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    try:
        return planner.get_ingredient_substitutes(plan_id=plan_id, ingredient_id=ingredient_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=_localize_error_detail(str(exc), en)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.post("/plans/{plan_id}/substitute-ingredient", response_model=PlanResponse)
def substitute_plan_ingredient(
    plan_id: str,
    payload: SubstituteIngredientRequest,
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> PlanResponse:
    en = _is_english(accept_language)
    plan_id = _validate_plan_id(plan_id, en=en)
    planner = _planner()
    try:
        return planner.substitute_ingredient(
            plan_id=plan_id,
            from_ingredient_id=payload.from_ingredient_id,
            to_ingredient_id=payload.to_ingredient_id,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=_localize_error_detail(str(exc), en)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=_localize_error_detail(str(exc), en)) from exc


@router.get("/ingredients", response_model=list[IngredientMeta])
def list_ingredients() -> list[IngredientMeta]:
    return get_price_service().get_ingredient_catalog()


@router.get("/settings", response_model=RuntimeSettings)
def get_settings() -> RuntimeSettings:
    price_settings = get_price_service().get_runtime_settings()
    llm = _planner().store.get_llm_settings()
    provider = llm["llm_provider"] if llm["llm_provider"] in ("none", "gemini", "openai") else "none"
    return RuntimeSettings(
        live_scraping_enabled=price_settings["live_scraping_enabled"],
        apify_token_configured=price_settings["apify_token_configured"],
        basketwatch_key_configured=price_settings["basketwatch_key_configured"],
        llm_provider=provider,  # type: ignore[arg-type]
        llm_key_configured=bool(llm["llm_api_key"]),
    )


@router.put("/settings/ai", response_model=RuntimeSettings)
def update_ai_settings(payload: UpdateAiSettingsRequest) -> RuntimeSettings:
    """Update optional AI recipe assistant settings without requiring an admin key."""
    _planner().store.update_llm_settings(
        llm_provider=payload.llm_provider,
        llm_api_key=payload.llm_api_key,
    )
    return get_settings()


@router.put("/settings", response_model=RuntimeSettings)
def update_settings(
    payload: UpdateSettingsRequest,
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
    authorization: Optional[str] = Header(default=None),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> RuntimeSettings:
    _require_admin(
        x_admin_key=x_admin_key,
        authorization=authorization,
        en=_is_english(accept_language),
    )
    price_service = get_price_service()
    price_service.configure_external_provider(
        apify_token=payload.apify_token,
        basketwatch_api_key=payload.basketwatch_api_key,
        live_scraping_enabled=payload.live_scraping_enabled,
    )
    planner = _planner()
    planner.store.update_llm_settings(
        llm_provider=payload.llm_provider,
        llm_api_key=payload.llm_api_key,
    )
    return get_settings()


@router.post("/app-access/verify", response_model=AppAccessVerifyResponse)
def verify_app_access(payload: AppAccessVerifyRequest) -> AppAccessVerifyResponse:
    res = _planner().store.verify_app_access(
        device_id=payload.device_id,
        installer_package=payload.installer_package,
        platform=payload.platform,
        passcode=payload.passcode,
    )
    return AppAccessVerifyResponse(**res)


@router.get("/app-access/config", response_model=AppAccessAdminConfig)
def get_app_access_config(
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
    authorization: Optional[str] = Header(default=None),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> AppAccessAdminConfig:
    _require_admin(
        x_admin_key=x_admin_key,
        authorization=authorization,
        en=_is_english(accept_language),
    )
    cfg = _planner().store.get_app_access_config()
    return AppAccessAdminConfig(**cfg)


@router.put("/app-access/config", response_model=AppAccessAdminConfig)
def update_app_access_config(
    payload: AppAccessAdminUpdate,
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
    authorization: Optional[str] = Header(default=None),
    accept_language: Optional[str] = Header(default=None, alias="Accept-Language"),
) -> AppAccessAdminConfig:
    _require_admin(
        x_admin_key=x_admin_key,
        authorization=authorization,
        en=_is_english(accept_language),
    )
    cfg = _planner().store.update_app_access_config(
        play_store_only=payload.play_store_only,
        add_device_id=payload.add_device_id,
        remove_device_id=payload.remove_device_id,
        unlock_passcode=payload.unlock_passcode,
    )
    return AppAccessAdminConfig(**cfg)
