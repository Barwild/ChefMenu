"""Standalone SQLite database for recipes, ingredients, prep times, and steps (Cookpad + ChefMenu)."""
from __future__ import annotations

import html
import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from app.catalog_ids import CANONICAL_INGREDIENTS
from app.planner.recipes import RECIPES

DEFAULT_RECIPE_DB_PATH = Path(__file__).resolve().parents[2] / "data" / "cookpad_recipes.db"
COOKPAD_SEARCH_URL = "https://cookpad.com/ec/buscar/comidas%20sanas%20y%20economicas"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_minutes(text: str) -> int | None:
    m_hr = re.search(r"(\d+)\s*(?:hora|horas|h\b)", text, re.I)
    m_min = re.search(r"(\d+)\s*(?:min|minutos)", text, re.I)
    total = 0
    if m_hr:
        total += int(m_hr.group(1)) * 60
    if m_min:
        total += int(m_min.group(1))
    return total if total > 0 else None


class CookpadRecipeDB:
    """Dedicated SQLite database storing recipes, ingredients, prep times, and cooking steps."""

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_RECIPE_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=5.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS recipes (
                    recipe_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    source_site TEXT NOT NULL,
                    source_url TEXT,
                    slot TEXT,
                    prep_minutes INTEGER,
                    servings INTEGER,
                    kcal_per_serving INTEGER,
                    protein_g INTEGER,
                    carbs_g INTEGER,
                    fat_g INTEGER,
                    diets_json TEXT NOT NULL,
                    tags_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_recipes_source_slot
                    ON recipes (source_site, slot);

                CREATE TABLE IF NOT EXISTS ingredients_catalog (
                    ingredient_id TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    aisle TEXT NOT NULL,
                    default_unit TEXT NOT NULL,
                    allergens_json TEXT NOT NULL,
                    diet_exclusions_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS recipe_ingredients (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    recipe_id TEXT NOT NULL,
                    position INTEGER NOT NULL,
                    raw_text TEXT NOT NULL,
                    ingredient_id TEXT,
                    amount REAL,
                    unit TEXT,
                    FOREIGN KEY (recipe_id) REFERENCES recipes (recipe_id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_recipe
                    ON recipe_ingredients (recipe_id);

                CREATE TABLE IF NOT EXISTS recipe_steps (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    recipe_id TEXT NOT NULL,
                    step_number INTEGER NOT NULL,
                    instruction TEXT NOT NULL,
                    FOREIGN KEY (recipe_id) REFERENCES recipes (recipe_id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_recipe_steps_recipe
                    ON recipe_steps (recipe_id);
                """
            )
            conn.commit()

    def sync_curated_recipes(self) -> dict[str, int]:
        """Store ChefMenu's canonical ingredients and curated recipes into SQLite."""
        now = _utc_now_iso()
        ing_rows = [
            (
                ing.ingredient_id,
                ing.name_es,
                ing.aisle_name,
                ing.default_unit,
                json.dumps(list(ing.allergens), ensure_ascii=False),
                json.dumps(list(ing.diet_exclusions), ensure_ascii=False),
            )
            for ing in CANONICAL_INGREDIENTS
        ]

        with self._connect() as conn:
            conn.executemany(
                """
                INSERT INTO ingredients_catalog (
                    ingredient_id, display_name, aisle, default_unit, allergens_json, diet_exclusions_json
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(ingredient_id) DO UPDATE SET
                    display_name=excluded.display_name,
                    aisle=excluded.aisle,
                    default_unit=excluded.default_unit,
                    allergens_json=excluded.allergens_json,
                    diet_exclusions_json=excluded.diet_exclusions_json
                """,
                ing_rows,
            )

            for r in RECIPES:
                conn.execute(
                    """
                    INSERT INTO recipes (
                        recipe_id, title, source_site, source_url, slot, prep_minutes, servings,
                        kcal_per_serving, protein_g, carbs_g, fat_g, diets_json, tags_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(recipe_id) DO UPDATE SET
                        title=excluded.title,
                        slot=excluded.slot,
                        prep_minutes=excluded.prep_minutes,
                        kcal_per_serving=excluded.kcal_per_serving,
                        protein_g=excluded.protein_g,
                        carbs_g=excluded.carbs_g,
                        fat_g=excluded.fat_g,
                        diets_json=excluded.diets_json,
                        tags_json=excluded.tags_json
                    """,
                    (
                        r.recipe_id,
                        r.title,
                        "chefmenu",
                        None,
                        r.slot,
                        r.prep_minutes,
                        1,
                        r.kcal_per_serving,
                        r.protein_g,
                        r.carbs_g,
                        r.fat_g,
                        json.dumps(list(r.diets), ensure_ascii=False),
                        json.dumps(list(r.tags), ensure_ascii=False),
                        now,
                    ),
                )
                conn.execute("DELETE FROM recipe_ingredients WHERE recipe_id = ?", (r.recipe_id,))
                conn.execute("DELETE FROM recipe_steps WHERE recipe_id = ?", (r.recipe_id,))
                for idx, ing in enumerate(r.ingredients, start=1):
                    conn.execute(
                        """
                        INSERT INTO recipe_ingredients (recipe_id, position, raw_text, ingredient_id, amount, unit)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (r.recipe_id, idx, f"{ing.amount} {ing.unit} {ing.ingredient_id}", ing.ingredient_id, ing.amount, ing.unit),
                    )
                for idx, step in enumerate(r.steps, start=1):
                    conn.execute(
                        """
                        INSERT INTO recipe_steps (recipe_id, step_number, instruction)
                        VALUES (?, ?, ?)
                        """,
                        (r.recipe_id, idx, step),
                    )
            conn.commit()

        return {"ingredients_catalog": len(ing_rows), "curated_recipes": len(RECIPES)}

    def scrape_and_store_cookpad(
        self,
        search_url: str = COOKPAD_SEARCH_URL,
        max_recipes: int = 25,
    ) -> dict[str, Any]:
        """Fetch recipes, ingredients, prep times, and steps from Cookpad search results."""
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
        now = _utc_now_iso()
        stored = 0
        total_ings = 0
        total_steps = 0

        with httpx.Client(headers=headers, follow_redirects=True, timeout=15.0) as client:
            resp = client.get(search_url)
            resp.raise_for_status()
            hrefs: list[str] = []
            seen: set[str] = set()
            for m in re.finditer(r'href="(/ec/recetas/\d+[^"]*)"', resp.text):
                path = m.group(1).split("?")[0]
                if path not in seen:
                    seen.add(path)
                    hrefs.append(path)
                if len(hrefs) >= max_recipes:
                    break

            with self._connect() as conn:
                for path in hrefs:
                    url = f"https://cookpad.com{path}"
                    try:
                        detail = client.get(url)
                        if detail.status_code != 200:
                            continue
                    except Exception:
                        continue

                    body = detail.text
                    h1 = re.search(r"<h1[^>]*>(.*?)</h1>", body, re.S)
                    if not h1:
                        continue
                    title = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", h1.group(1))).split())
                    if not title:
                        continue

                    cookpad_id = path.rstrip("/").split("/")[-1]
                    recipe_id = f"cookpad_{cookpad_id}"

                    # Prep/total time
                    prep_minutes = None
                    time_block = re.search(r'id="cooking_time_[^"]*"[^>]*>(.*?)</div>', body, re.S)
                    if time_block:
                        prep_minutes = _parse_minutes(html.unescape(re.sub(r"<[^>]+>", " ", time_block.group(1))))
                    if prep_minutes is None:
                        m_t = re.search(r"(\d+\s*(?:min|minutos|hora|horas))", body, re.I)
                        if m_t:
                            prep_minutes = _parse_minutes(m_t.group(1))

                    # Servings
                    servings = None
                    m_serv = re.search(r"(\d+)\s*(?:raciones|porciones|personas|comensales)", body, re.I)
                    if m_serv:
                        servings = int(m_serv.group(1))

                    # Ingredients
                    ing_matches = re.findall(r'id="ingredient_[^"]+"[^>]*>(.*?)</li>', body, re.S)
                    if not ing_matches:
                        ing_matches = re.findall(r'class="[^"]*ingredient[^"]*"[^>]*>(.*?)</li>', body, re.S)
                    raw_ings = [
                        " ".join(html.unescape(re.sub(r"<[^>]+>", " ", x)).split())
                        for x in ing_matches
                    ]
                    raw_ings = [x for x in raw_ings if x]

                    # Steps
                    step_matches = re.findall(r'id="step_[^"]+"[^>]*>(.*?)</li>', body, re.S)
                    steps = [
                        " ".join(html.unescape(re.sub(r"<[^>]+>", " ", x)).split())
                        for x in step_matches
                    ]
                    steps = [s for s in steps if s]

                    conn.execute(
                        """
                        INSERT INTO recipes (
                            recipe_id, title, source_site, source_url, slot, prep_minutes, servings,
                            kcal_per_serving, protein_g, carbs_g, fat_g, diets_json, tags_json, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(recipe_id) DO UPDATE SET
                            title=excluded.title,
                            source_url=excluded.source_url,
                            prep_minutes=excluded.prep_minutes,
                            servings=excluded.servings
                        """,
                        (
                            recipe_id,
                            title,
                            "cookpad",
                            url,
                            None,
                            prep_minutes,
                            servings,
                            None,
                            None,
                            None,
                            None,
                            json.dumps([], ensure_ascii=False),
                            json.dumps(["cookpad", "sana", "economica"], ensure_ascii=False),
                            now,
                        ),
                    )
                    conn.execute("DELETE FROM recipe_ingredients WHERE recipe_id = ?", (recipe_id,))
                    conn.execute("DELETE FROM recipe_steps WHERE recipe_id = ?", (recipe_id,))
                    for idx, raw_ing in enumerate(raw_ings, start=1):
                        conn.execute(
                            """
                            INSERT INTO recipe_ingredients (recipe_id, position, raw_text, ingredient_id, amount, unit)
                            VALUES (?, ?, ?, NULL, NULL, NULL)
                            """,
                            (recipe_id, idx, raw_ing),
                        )
                    for idx, step_text in enumerate(steps, start=1):
                        conn.execute(
                            """
                            INSERT INTO recipe_steps (recipe_id, step_number, instruction)
                            VALUES (?, ?, ?)
                            """,
                            (recipe_id, idx, step_text),
                        )
                    stored += 1
                    total_ings += len(raw_ings)
                    total_steps += len(steps)

                conn.commit()

        return {
            "cookpad_recipes_stored": stored,
            "cookpad_ingredient_lines": total_ings,
            "cookpad_steps": total_steps,
        }
