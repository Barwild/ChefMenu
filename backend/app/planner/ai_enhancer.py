"""Optional async AI culinary enhancer supporting Gemini and OpenAI via httpx REST.

Never crashes or delays plan generation: uses strict timeouts and falls back
cleanly to the deterministic plan if unconfigured, offline, or rate-limited.
"""
from __future__ import annotations

import json
import logging
from typing import Literal

import httpx

from app.schemas import PlanResponse

logger = logging.getLogger(__name__)

GEMINI_MODEL = "gemini-2.0-flash"
OPENAI_MODEL = "gpt-4o-mini"
HTTP_TIMEOUT_SECONDS = 6.0


def _build_prompt(plan: PlanResponse) -> str:
    sample_titles = []
    for day in plan.days[:3]:
        titles = ", ".join(m.title for m in day.meals)
        sample_titles.append(f"{day.day_name}: {titles}")
    menu_preview = "\n".join(sample_titles)

    sym = plan.currency_symbol or "€"
    return (
        f"Eres un chef y nutricionista experto en compras económicas en supermercados de {plan.country_name}.\n"
        f"Plan generado: {plan.period_days} días para {plan.request.people} persona(s), "
        f"dieta '{plan.request.diet_type}', objetivo '{plan.request.goal}', "
        f"supermercado elegido: {plan.selected_store_name}, "
        f"coste total estimado: {sym}{plan.estimated_total_eur:.2f} (presupuesto {sym}{plan.budget_eur:.2f}).\n"
        f"Muestra de platos:\n{menu_preview}\n\n"
        "Devuelve SOLO un objeto JSON válido con la clave 'chef_tips' conteniendo una lista de "
        "exactamente 2 consejos breves y prácticos en español (máximo 160 caracteres cada uno) "
        "sobre batch cooking, conservación o variaciones rápidas para este menú."
    )


def _extract_tips_from_text(text: str) -> list[str]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        lines = [ln for ln in cleaned.splitlines() if not ln.strip().startswith("```")]
        cleaned = "\n".join(lines).strip()
    data = json.loads(cleaned)
    raw_tips = data.get("chef_tips", [])
    if not isinstance(raw_tips, list):
        return []
    return [str(t).strip() for t in raw_tips if str(t).strip()][:3]


async def _call_gemini(api_key: str, prompt: str) -> list[str]:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent"
    )
    headers = {
        "x-goog-api-key": api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.4,
            "responseMimeType": "application/json",
            "maxOutputTokens": 250,
        },
    }
    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
    text = body["candidates"][0]["content"]["parts"][0]["text"]
    return _extract_tips_from_text(text)


async def _call_openai(api_key: str, prompt: str) -> list[str]:
    url = "https://api.openai.com/v1/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": OPENAI_MODEL,
        "temperature": 0.4,
        "max_tokens": 250,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "Responde siempre con JSON válido en español."},
            {"role": "user", "content": prompt},
        ],
    }
    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
    text = body["choices"][0]["message"]["content"]
    return _extract_tips_from_text(text)


async def enhance_plan_with_ai(
    plan: PlanResponse,
    provider: Literal["none", "gemini", "openai"] | str,
    api_key: str,
) -> PlanResponse:
    """Optionally enrich plan tips with Gemini or OpenAI; zero-crash fallback."""
    if not plan.request.use_ai_recipes or provider not in ("gemini", "openai") or not api_key.strip():
        return plan

    prompt = _build_prompt(plan)
    try:
        if provider == "gemini":
            chef_tips = await _call_gemini(api_key.strip(), prompt)
        else:
            chef_tips = await _call_openai(api_key.strip(), prompt)
    except Exception as exc:
        logger.warning("AI enhancer (%s) fallback to deterministic plan: %s", provider, exc)
        return plan

    if not chef_tips:
        return plan

    enriched_tips = [f"Chef IA: {t}" for t in chef_tips] + list(plan.tips)
    return plan.model_copy(update={"tips": enriched_tips, "ai_enhanced": True})
