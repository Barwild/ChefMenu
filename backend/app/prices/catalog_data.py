"""Curated Ireland & European supermarket store metadata and reference price catalog.

Covers all 7 countries (IE, ES, GB, PT, FR, DE, IT) and 52 major supermarkets across
100% of canonical ingredients in `app.catalog_ids.CANONICAL_INGREDIENTS`
(72 ingredients x 52 stores = 3,744 entries), preserving exact curated entries for
the original 5 Irish supermarkets.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.prices.europe_catalog import (
    ALL_EUROPE_STORE_IDS,
    COUNTRIES_META,
    COUNTRY_ORDER,
    EUROPE_STORE_SPECS,
    generate_store_catalog_row,
)
from app.schemas import CountryCode, PriceSource, StoreId, StoreInfo, StoreProductPrice

STORE_IDS: tuple[StoreId, ...] = COUNTRIES_META["IE"].store_ids

REFERENCE_CATALOG_UPDATED_AT = "2026-03-15T09:00:00Z"


@dataclass(frozen=True)
class StoreMetaSpec:
    store_id: StoreId
    country_code: CountryCode
    currency_code: str
    currency_symbol: str
    name: str
    short_name: str
    brand_color: str
    accent_color: str
    loyalty_program: str
    loyalty_tip: str
    website: str


STORE_META_SPECS: dict[StoreId, StoreMetaSpec] = {
    sid: StoreMetaSpec(
        store_id=spec.store_id,
        country_code=spec.country_code,
        currency_code=spec.currency_code,
        currency_symbol=spec.currency_symbol,
        name=spec.name,
        short_name=spec.short_name,
        brand_color=spec.brand_color,
        accent_color=spec.accent_color,
        loyalty_program=spec.loyalty_program,
        loyalty_tip=spec.loyalty_tip,
        website=spec.website,
    )
    for sid, spec in EUROPE_STORE_SPECS.items()
}


def compute_unit_price(
    price_eur: float,
    pack_size: float,
    pack_unit: Literal["g", "ml", "ud"],
    currency_symbol: str = "€",
) -> tuple[float, str]:
    """Compute standardized unit price and formatted label with currency symbol."""
    if pack_size <= 0:
        raise ValueError(f"pack_size must be positive, got {pack_size}")
    if pack_unit == "g":
        unit_price = round((price_eur / pack_size) * 1000.0, 2)
        return unit_price, f"{currency_symbol}{unit_price:.2f}/kg"
    if pack_unit == "ml":
        unit_price = round((price_eur / pack_size) * 1000.0, 2)
        return unit_price, f"{currency_symbol}{unit_price:.2f}/L"
    unit_price = round(price_eur / pack_size, 2)
    return unit_price, f"{currency_symbol}{unit_price:.2f}/ud"


def build_store_info(
    store_id: StoreId,
    item_count: int,
    price_freshness: PriceSource = "reference",
    last_updated: Optional[str] = REFERENCE_CATALOG_UPDATED_AT,
) -> StoreInfo:
    spec = STORE_META_SPECS[store_id]
    return StoreInfo(
        store_id=spec.store_id,
        country_code=spec.country_code,
        currency_code=spec.currency_code,
        currency_symbol=spec.currency_symbol,
        name=spec.name,
        short_name=spec.short_name,
        brand_color=spec.brand_color,
        accent_color=spec.accent_color,
        loyalty_program=spec.loyalty_program,
        loyalty_tip=spec.loyalty_tip,
        website=spec.website,
        item_count=item_count,
        price_freshness=price_freshness,
        last_updated=last_updated,
    )


# Entry tuple format per store:
# (product_name, brand, pack_size, price_eur, promo_price_eur, loyalty_label)
CatalogRow = tuple[str, str, float, float, Optional[float], Optional[str]]

_RAW_CATALOG: dict[str, dict[StoreId, CatalogRow]] = {
    # ==================== FRUTAS Y VERDURAS ====================
    "platano": {
        "aldi": ("Nature's Pick Fairtrade Bananas 5 Pack", "Nature's Pick", 750, 1.15, 0.89, "Aldi Super 6"),
        "lidl": ("Oaklands Fairtrade Bananas 5 Pack", "Oaklands", 750, 1.19, None, None),
        "tesco": ("Tesco Fairtrade Bananas 5 Pack", "Tesco", 750, 1.35, 1.15, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Fairtrade Bananas 5 Pack", "Dunnes Stores", 750, 1.39, None, None),
        "supervalu": ("Fyffes Fairtrade Bananas 5 Pack", "Fyffes", 750, 1.49, None, None),
    },
    "manzana": {
        "aldi": ("Nature's Pick Gala Apples 6 Pack", "Nature's Pick", 840, 1.59, None, None),
        "lidl": ("Oaklands Royal Gala Apples 6 Pack", "Oaklands", 840, 1.55, 1.29, "Lidl Plus"),
        "tesco": ("Tesco Gala Apples 6 Pack", "Tesco", 840, 1.85, None, None),
        "dunnes": ("Dunnes Stores Irish Gala Apples 6 Pack", "Dunnes Stores", 840, 1.99, None, None),
        "supervalu": ("SuperValu Irish Royal Gala Apples 6 Pack", "SuperValu", 840, 2.09, None, None),
    },
    "arandanos": {
        "aldi": ("Nature's Pick Blueberries 150g", "Nature's Pick", 150, 1.69, 1.29, "Aldi Super 6"),
        "lidl": ("Oaklands Fresh Blueberries 150g", "Oaklands", 150, 1.75, None, None),
        "tesco": ("Tesco Blueberries 150g", "Tesco", 150, 2.19, 1.75, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Blueberries 150g", "Dunnes Stores", 150, 2.25, None, None),
        "supervalu": ("Keelings Fresh Blueberries 150g", "Keelings", 150, 2.49, None, None),
    },
    "fresas": {
        "aldi": ("Nature's Pick Irish Strawberries 400g", "Nature's Pick", 400, 2.59, None, None),
        "lidl": ("Oaklands Irish Strawberries 400g", "Oaklands", 400, 2.49, None, None),
        "tesco": ("Tesco Irish Strawberries 400g", "Tesco", 400, 2.99, 2.50, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish Strawberries 400g", "Dunnes Stores", 400, 3.19, None, None),
        "supervalu": ("Keelings Irish Strawberries 400g", "Keelings", 400, 3.39, None, None),
    },
    "limon": {
        "aldi": ("Nature's Pick Unwaxed Lemons 4 Pack", "Nature's Pick", 4, 0.99, None, None),
        "lidl": ("Oaklands Lemons 4 Pack", "Oaklands", 4, 0.99, None, None),
        "tesco": ("Tesco Lemons 4 Pack", "Tesco", 4, 1.25, None, None),
        "dunnes": ("Dunnes Stores Lemons 4 Pack", "Dunnes Stores", 4, 1.29, None, None),
        "supervalu": ("SuperValu Unwaxed Lemons 4 Pack", "SuperValu", 4, 1.39, None, None),
    },
    "aguacate": {
        "aldi": ("Nature's Pick Ripe & Ready Avocados 2 Pack", "Nature's Pick", 2, 1.65, None, None),
        "lidl": ("Oaklands Ready to Eat Avocados 2 Pack", "Oaklands", 2, 1.69, 1.39, "Lidl Plus"),
        "tesco": ("Tesco Ripe & Ready Avocados 2 Pack", "Tesco", 2, 1.99, None, None),
        "dunnes": ("Dunnes Stores Ripe Avocados 2 Pack", "Dunnes Stores", 2, 2.09, None, None),
        "supervalu": ("SuperValu Ripe & Ready Avocados 2 Pack", "SuperValu", 2, 2.19, None, None),
    },
    "tomate": {
        "aldi": ("Nature's Pick Irish Salad Tomatoes 6 Pack", "Nature's Pick", 500, 1.09, None, None),
        "lidl": ("Oaklands Salad Tomatoes 6 Pack", "Oaklands", 500, 1.05, None, None),
        "tesco": ("Tesco Salad Tomatoes 6 Pack", "Tesco", 500, 1.29, None, None),
        "dunnes": ("Dunnes Stores Irish Salad Tomatoes 6 Pack", "Dunnes Stores", 500, 1.35, None, None),
        "supervalu": ("SuperValu Irish Salad Tomatoes 6 Pack", "SuperValu", 500, 1.45, None, None),
    },
    "tomate_cherry": {
        "aldi": ("Nature's Pick Irish Cherry Tomatoes 250g", "Nature's Pick", 250, 0.99, None, None),
        "lidl": ("Oaklands Cherry Tomatoes 250g", "Oaklands", 250, 0.99, None, None),
        "tesco": ("Tesco Cherry Tomatoes 250g", "Tesco", 250, 1.25, None, None),
        "dunnes": ("Dunnes Stores Baby Plum Cherry Tomatoes 250g", "Dunnes Stores", 250, 1.35, None, None),
        "supervalu": ("SuperValu Irish Cherry Tomatoes 250g", "SuperValu", 250, 1.45, None, None),
    },
    "cebolla": {
        "aldi": ("Nature's Pick Brown Onions 1kg", "Nature's Pick", 1000, 0.99, None, None),
        "lidl": ("Oaklands Irish Brown Onions 1kg", "Oaklands", 1000, 0.99, None, None),
        "tesco": ("Tesco Brown Onions 1kg", "Tesco", 1000, 1.19, None, None),
        "dunnes": ("Dunnes Stores Brown Onions 1kg", "Dunnes Stores", 1000, 1.25, None, None),
        "supervalu": ("SuperValu Irish Brown Onions 1kg", "SuperValu", 1000, 1.29, None, None),
    },
    "ajo": {
        "aldi": ("Nature's Pick Garlic Bulbs 4 Pack", "Nature's Pick", 4, 0.89, None, None),
        "lidl": ("Oaklands Garlic 4 Pack", "Oaklands", 4, 0.89, None, None),
        "tesco": ("Tesco Garlic 4 Pack", "Tesco", 4, 1.09, None, None),
        "dunnes": ("Dunnes Stores Garlic 4 Pack", "Dunnes Stores", 4, 1.15, None, None),
        "supervalu": ("SuperValu Garlic Bulbs 4 Pack", "SuperValu", 4, 1.19, None, None),
    },
    "patata": {
        "aldi": ("Nature's Pick Irish Rooster Potatoes 2kg", "Nature's Pick", 2000, 2.39, 1.79, "Aldi Super 6"),
        "lidl": ("Oaklands Irish Rooster Potatoes 2kg", "Oaklands", 2000, 2.45, None, None),
        "tesco": ("Tesco Irish Rooster Potatoes 2kg", "Tesco", 2000, 2.89, 2.25, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish Rooster Potatoes 2kg", "Dunnes Stores", 2000, 2.99, None, None),
        "supervalu": ("SuperValu Irish Rooster Potatoes 2kg", "SuperValu", 2000, 3.19, None, None),
    },
    "boniato": {
        "aldi": ("Nature's Pick Sweet Potatoes 750g", "Nature's Pick", 750, 1.29, None, None),
        "lidl": ("Oaklands Sweet Potatoes 750g", "Oaklands", 750, 1.25, None, None),
        "tesco": ("Tesco Sweet Potatoes 750g", "Tesco", 750, 1.55, None, None),
        "dunnes": ("Dunnes Stores Sweet Potatoes 750g", "Dunnes Stores", 750, 1.65, None, None),
        "supervalu": ("SuperValu Sweet Potatoes 750g", "SuperValu", 750, 1.75, None, None),
    },
    "zanahoria": {
        "aldi": ("Nature's Pick Irish Carrots 1kg", "Nature's Pick", 1000, 0.99, 0.69, "Aldi Super 6"),
        "lidl": ("Oaklands Irish Carrots 1kg", "Oaklands", 1000, 0.99, None, None),
        "tesco": ("Tesco Irish Carrots 1kg", "Tesco", 1000, 1.19, None, None),
        "dunnes": ("Dunnes Stores Irish Carrots 1kg", "Dunnes Stores", 1000, 1.25, None, None),
        "supervalu": ("SuperValu Irish Carrots 1kg", "SuperValu", 1000, 1.29, None, None),
    },
    "espinacas": {
        "aldi": ("Nature's Pick Washed Baby Spinach 250g", "Nature's Pick", 250, 1.19, None, None),
        "lidl": ("Oaklands Baby Spinach 250g", "Oaklands", 250, 1.15, None, None),
        "tesco": ("Tesco Baby Spinach 250g", "Tesco", 250, 1.39, None, None),
        "dunnes": ("Dunnes Stores Baby Spinach 250g", "Dunnes Stores", 250, 1.49, None, None),
        "supervalu": ("SuperValu Baby Spinach Leaves 250g", "SuperValu", 250, 1.59, None, None),
    },
    "brocoli": {
        "aldi": ("Nature's Pick Irish Broccoli 350g", "Nature's Pick", 350, 0.95, 0.69, "Aldi Super 6"),
        "lidl": ("Oaklands Broccoli 350g", "Oaklands", 350, 0.95, None, None),
        "tesco": ("Tesco Broccoli 350g", "Tesco", 350, 1.15, None, None),
        "dunnes": ("Dunnes Stores Irish Broccoli 350g", "Dunnes Stores", 350, 1.19, None, None),
        "supervalu": ("SuperValu Irish Broccoli 350g", "SuperValu", 350, 1.29, None, None),
    },
    "calabacin": {
        "aldi": ("Nature's Pick Courgettes 450g", "Nature's Pick", 450, 1.19, None, None),
        "lidl": ("Oaklands Courgettes 450g", "Oaklands", 450, 1.15, None, None),
        "tesco": ("Tesco Courgettes 450g", "Tesco", 450, 1.39, None, None),
        "dunnes": ("Dunnes Stores Courgettes 450g", "Dunnes Stores", 450, 1.45, None, None),
        "supervalu": ("SuperValu Courgettes 450g", "SuperValu", 450, 1.55, None, None),
    },
    "pimiento": {
        "aldi": ("Nature's Pick Mixed Sweet Peppers 3 Pack", "Nature's Pick", 500, 1.49, None, None),
        "lidl": ("Oaklands Mixed Peppers 3 Pack", "Oaklands", 500, 1.45, 1.19, "Lidl Plus"),
        "tesco": ("Tesco Red & Mixed Peppers 3 Pack", "Tesco", 500, 1.75, None, None),
        "dunnes": ("Dunnes Stores Sweet Peppers 3 Pack", "Dunnes Stores", 500, 1.85, None, None),
        "supervalu": ("SuperValu Sweet Peppers 3 Pack", "SuperValu", 500, 1.95, None, None),
    },
    "pepino": {
        "aldi": ("Nature's Pick Whole Cucumber", "Nature's Pick", 1, 0.85, None, None),
        "lidl": ("Oaklands Irish Cucumber", "Oaklands", 1, 0.85, None, None),
        "tesco": ("Tesco Whole Cucumber", "Tesco", 1, 0.99, None, None),
        "dunnes": ("Dunnes Stores Irish Cucumber", "Dunnes Stores", 1, 1.05, None, None),
        "supervalu": ("SuperValu Irish Cucumber", "SuperValu", 1, 1.09, None, None),
    },
    "lechuga": {
        "aldi": ("Nature's Pick Mixed Salad Leaves 150g", "Nature's Pick", 150, 1.09, None, None),
        "lidl": ("Oaklands Bistro Salad Mix 150g", "Oaklands", 150, 1.09, None, None),
        "tesco": ("Tesco Mixed Leaf Salad 150g", "Tesco", 150, 1.35, None, None),
        "dunnes": ("Dunnes Stores Mixed Salad Leaves 150g", "Dunnes Stores", 150, 1.45, None, None),
        "supervalu": ("SuperValu Crisp Mixed Salad 150g", "SuperValu", 150, 1.55, None, None),
    },
    "champinones": {
        "aldi": ("Nature's Pick Irish Chestnut Mushrooms 250g", "Nature's Pick", 250, 1.09, None, None),
        "lidl": ("Oaklands Irish Chestnut Mushrooms 250g", "Oaklands", 250, 1.09, None, None),
        "tesco": ("Tesco Irish Chestnut Mushrooms 250g", "Tesco", 250, 1.29, None, None),
        "dunnes": ("Dunnes Stores Irish Chestnut Mushrooms 250g", "Dunnes Stores", 250, 1.39, None, None),
        "supervalu": ("SuperValu Irish Chestnut Mushrooms 250g", "SuperValu", 250, 1.49, None, None),
    },
    "coliflor": {
        "aldi": ("Nature's Pick Irish Cauliflower 650g", "Nature's Pick", 650, 1.29, None, None),
        "lidl": ("Oaklands Cauliflower 650g", "Oaklands", 650, 1.25, None, None),
        "tesco": ("Tesco Cauliflower 650g", "Tesco", 650, 1.49, None, None),
        "dunnes": ("Dunnes Stores Irish Cauliflower 650g", "Dunnes Stores", 650, 1.59, None, None),
        "supervalu": ("SuperValu Irish Cauliflower 650g", "SuperValu", 650, 1.69, None, None),
    },
    "judias_verdes": {
        "aldi": ("Nature's Pick Fine Green Beans 200g", "Nature's Pick", 200, 1.19, None, None),
        "lidl": ("Oaklands Fine Green Beans 200g", "Oaklands", 200, 1.19, None, None),
        "tesco": ("Tesco Fine Green Beans 200g", "Tesco", 200, 1.45, None, None),
        "dunnes": ("Dunnes Stores Fine Green Beans 200g", "Dunnes Stores", 200, 1.49, None, None),
        "supervalu": ("SuperValu Fine Green Beans 200g", "SuperValu", 200, 1.59, None, None),
    },

    # ==================== CARNES Y PESCADOS ====================
    "pechuga_pollo": {
        "aldi": ("Butcher's Selection Irish Chicken Breast Fillets 600g", "Butcher's Selection", 600, 5.49, None, None),
        "lidl": ("Glensallagh Irish Chicken Breast Fillets 600g", "Glensallagh", 600, 5.49, 4.79, "Lidl Plus"),
        "tesco": ("Tesco Irish Chicken Breast Fillets 600g", "Tesco", 600, 6.29, 5.50, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish Chicken Breast Fillets 600g", "Dunnes Stores", 600, 6.49, None, None),
        "supervalu": ("SuperValu Irish Chicken Breast Fillets 600g", "SuperValu", 600, 6.79, 5.99, "Real Rewards"),
    },
    "muslo_pollo": {
        "aldi": ("Butcher's Selection Irish Chicken Thighs 800g", "Butcher's Selection", 800, 3.29, None, None),
        "lidl": ("Glensallagh Irish Chicken Thighs 800g", "Glensallagh", 800, 3.35, None, None),
        "tesco": ("Tesco Irish Chicken Thighs 800g", "Tesco", 800, 3.79, None, None),
        "dunnes": ("Dunnes Stores Irish Chicken Thighs 800g", "Dunnes Stores", 800, 3.99, None, None),
        "supervalu": ("SuperValu Irish Chicken Thighs 800g", "SuperValu", 800, 4.19, None, None),
    },
    "pavo_picado": {
        "aldi": ("Butcher's Selection Irish Lean Turkey Mince 450g", "Butcher's Selection", 450, 3.49, None, None),
        "lidl": ("Glensallagh Irish Lean Turkey Mince 450g", "Glensallagh", 450, 3.49, None, None),
        "tesco": ("Tesco Irish Lean Turkey Breast Mince 450g", "Tesco", 450, 4.19, 3.50, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish Lean Turkey Mince 450g", "Dunnes Stores", 450, 4.29, None, None),
        "supervalu": ("SuperValu Irish Lean Turkey Mince 450g", "SuperValu", 450, 4.49, None, None),
    },
    "ternera_picada": {
        "aldi": ("Butcher's Selection Irish 5% Fat Beef Mince 500g", "Butcher's Selection", 500, 4.49, None, None),
        "lidl": ("Glensallagh Irish 5% Lean Beef Mince 500g", "Glensallagh", 500, 4.49, None, None),
        "tesco": ("Tesco Irish 5% Fat Beef Mince 500g", "Tesco", 500, 5.19, 4.50, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish 5% Lean Beef Mince 500g", "Dunnes Stores", 500, 5.39, None, None),
        "supervalu": ("SuperValu Irish 5% Lean Steak Mince 500g", "SuperValu", 500, 5.69, None, None),
    },
    "lomo_cerdo": {
        "aldi": ("Butcher's Selection Irish Pork Loin Steaks 500g", "Butcher's Selection", 500, 3.49, 2.99, "Aldi Super 6"),
        "lidl": ("Glensallagh Irish Pork Loin Medallions 500g", "Glensallagh", 500, 3.59, None, None),
        "tesco": ("Tesco Irish Pork Loin Steaks 500g", "Tesco", 500, 4.19, None, None),
        "dunnes": ("Dunnes Stores Irish Pork Loin Steaks 500g", "Dunnes Stores", 500, 4.29, None, None),
        "supervalu": ("SuperValu Irish Pork Loin Steaks 500g", "SuperValu", 500, 4.49, None, None),
    },
    "salmon": {
        "aldi": ("Skellig Bay 2 Irish Salmon Darnes 240g", "Skellig Bay", 240, 4.29, None, None),
        "lidl": ("Ocean Sea 2 Salmon Darnes 240g", "Ocean Sea", 240, 4.35, None, None),
        "tesco": ("Tesco 2 Boneless Salmon Fillets 240g", "Tesco", 240, 5.19, 4.25, "Clubcard Price"),
        "dunnes": ("Dunnes Stores 2 Irish Salmon Darnes 240g", "Dunnes Stores", 240, 5.29, None, None),
        "supervalu": ("SuperValu 2 Fresh Irish Salmon Darnes 240g", "SuperValu", 240, 5.49, 4.75, "Real Rewards"),
    },
    "bacalao": {
        "aldi": ("Skellig Bay 2 Cod Fillets 250g", "Skellig Bay", 250, 3.99, None, None),
        "lidl": ("Ocean Sea 2 Atlantic Cod Fillets 250g", "Ocean Sea", 250, 3.99, None, None),
        "tesco": ("Tesco 2 Cod Fillets 250g", "Tesco", 250, 4.69, None, None),
        "dunnes": ("Dunnes Stores 2 Fresh Cod Fillets 250g", "Dunnes Stores", 250, 4.89, None, None),
        "supervalu": ("SuperValu 2 Fresh Cod Fillets 250g", "SuperValu", 250, 5.19, None, None),
    },
    "atun_lata": {
        "aldi": ("The Fishmonger Tuna Chunks in Brine 4x145g", "The Fishmonger", 580, 3.19, None, None),
        "lidl": ("Nixe Tuna Chunks in Brine 4x145g", "Nixe", 580, 3.15, None, None),
        "tesco": ("Tesco Tuna Chunks in Brine 4x145g", "Tesco", 580, 3.85, 3.25, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Tuna Chunks in Brine 4x145g", "Dunnes Stores", 580, 3.99, None, None),
        "supervalu": ("John West Tuna Chunks in Brine 4x145g", "John West", 580, 4.79, 3.99, "Real Rewards"),
    },
    "gambas": {
        "aldi": ("Skellig Bay Raw Peeled King Prawns 180g", "Skellig Bay", 180, 3.29, None, None),
        "lidl": ("Ocean Sea Raw King Prawns 180g", "Ocean Sea", 180, 3.35, None, None),
        "tesco": ("Tesco Raw Peeled King Prawns 180g", "Tesco", 180, 3.99, None, None),
        "dunnes": ("Dunnes Stores Raw King Prawns 180g", "Dunnes Stores", 180, 4.19, None, None),
        "supervalu": ("SuperValu Raw Peeled King Prawns 180g", "SuperValu", 180, 4.49, None, None),
    },

    # ==================== PROTEÍNA VEGETAL ====================
    "tofu": {
        "aldi": ("Plant Menu Organic Firm Tofu 300g", "Plant Menu", 300, 1.89, None, None),
        "lidl": ("Vemondo Organic Natural Tofu 300g", "Vemondo", 300, 1.85, None, None),
        "tesco": ("Tesco Plant Chef Firm Tofu 300g", "Tesco Plant Chef", 300, 2.25, None, None),
        "dunnes": ("Dunnes Stores Organic Firm Tofu 300g", "Dunnes Stores", 300, 2.39, None, None),
        "supervalu": ("Cauldron Organic Firm Tofu 300g", "Cauldron", 300, 2.69, None, None),
    },
    "garbanzos": {
        "aldi": ("Four Seasons Chickpeas in Water 400g", "Four Seasons", 400, 0.59, None, None),
        "lidl": ("Freshona Chickpeas in Water 400g", "Freshona", 400, 0.59, None, None),
        "tesco": ("Tesco Chickpeas in Water 400g", "Tesco", 400, 0.75, None, None),
        "dunnes": ("Dunnes Stores Chickpeas in Water 400g", "Dunnes Stores", 400, 0.79, None, None),
        "supervalu": ("SuperValu Chickpeas in Water 400g", "SuperValu", 400, 0.85, None, None),
    },
    "lentejas": {
        "aldi": ("Foodie Market Red Split Lentils 500g", "Foodie Market", 500, 1.29, None, None),
        "lidl": ("Golden Sun Red Split Lentils 500g", "Golden Sun", 500, 1.25, None, None),
        "tesco": ("Tesco Red Split Lentils 500g", "Tesco", 500, 1.55, None, None),
        "dunnes": ("Dunnes Stores Red Split Lentils 500g", "Dunnes Stores", 500, 1.59, None, None),
        "supervalu": ("SuperValu Red Split Lentils 500g", "SuperValu", 500, 1.69, None, None),
    },
    "alubias_negras": {
        "aldi": ("Four Seasons Black Beans in Water 400g", "Four Seasons", 400, 0.65, None, None),
        "lidl": ("Freshona Black Beans 400g", "Freshona", 400, 0.65, None, None),
        "tesco": ("Tesco Black Beans in Water 400g", "Tesco", 400, 0.85, None, None),
        "dunnes": ("Dunnes Stores Black Beans 400g", "Dunnes Stores", 400, 0.89, None, None),
        "supervalu": ("SuperValu Black Beans in Water 400g", "SuperValu", 400, 0.95, None, None),
    },
    "hummus": {
        "aldi": ("The Deli Classic Houmous 200g", "The Deli", 200, 0.99, None, None),
        "lidl": ("Chef Select Classic Houmous 200g", "Chef Select", 200, 0.99, None, None),
        "tesco": ("Tesco Classic Houmous 200g", "Tesco", 200, 1.29, None, None),
        "dunnes": ("Dunnes Stores Classic Houmous 200g", "Dunnes Stores", 200, 1.39, None, None),
        "supervalu": ("SuperValu Classic Houmous 200g", "SuperValu", 200, 1.49, None, None),
    },

    # ==================== LÁCTEOS Y HUEVOS ====================
    "huevos": {
        "aldi": ("Healy's Farm 12 Irish Free Range Eggs", "Healy's Farm", 12, 3.19, None, None),
        "lidl": ("Connell Farm 12 Irish Free Range Eggs", "Connell Farm", 12, 3.19, None, None),
        "tesco": ("Tesco 12 Irish Free Range Medium Eggs", "Tesco", 12, 3.59, 3.15, "Clubcard Price"),
        "dunnes": ("Dunnes Stores 12 Irish Free Range Eggs", "Dunnes Stores", 12, 3.69, None, None),
        "supervalu": ("SuperValu 12 Irish Free Range Eggs", "SuperValu", 12, 3.85, None, None),
    },
    "leche": {
        "aldi": ("Clonbawn Irish Low Fat Fresh Milk 2L", "Clonbawn", 2000, 2.09, None, None),
        "lidl": ("Coolree Creamery Irish Low Fat Milk 2L", "Coolree Creamery", 2000, 2.09, None, None),
        "tesco": ("Tesco Irish Light Semi-Skimmed Milk 2L", "Tesco", 2000, 2.19, None, None),
        "dunnes": ("Dunnes Stores Irish Low Fat Milk 2L", "Dunnes Stores", 2000, 2.25, None, None),
        "supervalu": ("Avonmore Super Milk Low Fat 2L", "Avonmore", 2000, 2.69, 2.35, "Real Rewards"),
    },
    "bebida_avena": {
        "aldi": ("Acti Leaf Unsweetened Oat Drink 1L", "Acti Leaf", 1000, 1.29, None, None),
        "lidl": ("Vemondo Unsweetened Oat Drink 1L", "Vemondo", 1000, 1.29, None, None),
        "tesco": ("Tesco Unsweetened Oat Drink 1L", "Tesco", 1000, 1.55, None, None),
        "dunnes": ("Dunnes Stores Unsweetened Oat Drink 1L", "Dunnes Stores", 1000, 1.65, None, None),
        "supervalu": ("Alpro Oat No Sugars Drink 1L", "Alpro", 1000, 2.39, 1.85, "Real Rewards"),
    },
    "yogur_griego": {
        "aldi": ("Brooklea Authentic Greek Style Natural Yogurt 500g", "Brooklea", 500, 1.39, None, None),
        "lidl": ("Milbona Greek Style Natural Yogurt 500g", "Milbona", 500, 1.39, None, None),
        "tesco": ("Tesco Greek Style Natural Yogurt 500g", "Tesco", 500, 1.69, None, None),
        "dunnes": ("Dunnes Stores Irish Greek Style Yogurt 500g", "Dunnes Stores", 500, 1.79, None, None),
        "supervalu": ("Glenisk Organic Greek Style Natural Yogurt 500g", "Glenisk", 500, 2.39, 1.99, "Real Rewards"),
    },
    "yogur_soja": {
        "aldi": ("Plant Menu Plain Soya Yogurt Alternative 500g", "Plant Menu", 500, 1.59, None, None),
        "lidl": ("Vemondo Natural Soya Yogurt 500g", "Vemondo", 500, 1.55, None, None),
        "tesco": ("Tesco Free From Soya Plain Yogurt 500g", "Tesco", 500, 1.95, None, None),
        "dunnes": ("Alpro Plantgurt Plain No Sugars 500g", "Alpro", 500, 2.49, None, None),
        "supervalu": ("Alpro Plain Soya Alternative to Yogurt 500g", "Alpro", 500, 2.59, None, None),
    },
    "queso_feta": {
        "aldi": ("Lyttos Authentic Greek Feta Cheese 200g", "Lyttos", 200, 1.49, None, None),
        "lidl": ("Eridanous Greek Feta Cheese 200g", "Eridanous", 200, 1.49, None, None),
        "tesco": ("Tesco Greek Feta Cheese 200g", "Tesco", 200, 1.89, None, None),
        "dunnes": ("Dunnes Stores Greek Feta Cheese 200g", "Dunnes Stores", 200, 1.99, None, None),
        "supervalu": ("SuperValu Authentic Greek Feta 200g", "SuperValu", 200, 2.19, None, None),
    },
    "queso_cheddar": {
        "aldi": ("Ardagh Irish Mature Red Cheddar 200g", "Ardagh", 200, 1.89, None, None),
        "lidl": ("Rathdaragh Irish Mature Cheddar 200g", "Rathdaragh", 200, 1.89, None, None),
        "tesco": ("Tesco Irish Mature Cheddar 200g", "Tesco", 200, 2.29, 1.90, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish Mature Cheddar 200g", "Dunnes Stores", 200, 2.39, None, None),
        "supervalu": ("SuperValu Irish Mature Cheddar 200g", "SuperValu", 200, 2.49, None, None),
    },
    "queso_cottage": {
        "aldi": ("Brooklea Natural Cottage Cheese 300g", "Brooklea", 300, 1.09, None, None),
        "lidl": ("Milbona Natural Cottage Cheese 300g", "Milbona", 300, 1.09, None, None),
        "tesco": ("Tesco Natural Cottage Cheese 300g", "Tesco", 300, 1.35, None, None),
        "dunnes": ("Dunnes Stores Natural Cottage Cheese 300g", "Dunnes Stores", 300, 1.39, None, None),
        "supervalu": ("SuperValu Natural Cottage Cheese 300g", "SuperValu", 300, 1.49, None, None),
    },
    "mantequilla": {
        "aldi": ("Kilkeely Irish Creamery Butter 227g", "Kilkeely", 227, 1.89, None, None),
        "lidl": ("Dairy Manor Irish Creamery Butter 227g", "Dairy Manor", 227, 1.89, None, None),
        "tesco": ("Tesco Irish Creamery Butter 227g", "Tesco", 227, 2.15, None, None),
        "dunnes": ("Dunnes Stores Irish Creamery Butter 227g", "Dunnes Stores", 227, 2.19, None, None),
        "supervalu": ("Kerrygold Pure Irish Butter 227g", "Kerrygold", 227, 2.75, 2.35, "Real Rewards"),
    },

    # ==================== GRANOS, PASTA Y LEGUMBRES ====================
    "arroz_basmati": {
        "aldi": ("Worldwide Foods Basmati Rice 1kg", "Worldwide Foods", 1000, 1.79, None, None),
        "lidl": ("Golden Sun Basmati Rice 1kg", "Golden Sun", 1000, 1.79, None, None),
        "tesco": ("Tesco Basmati Rice 1kg", "Tesco", 1000, 2.19, 1.85, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Basmati Rice 1kg", "Dunnes Stores", 1000, 2.25, None, None),
        "supervalu": ("SuperValu Basmati Rice 1kg", "SuperValu", 1000, 2.39, None, None),
    },
    "arroz_integral": {
        "aldi": ("Worldwide Foods Wholegrain Brown Rice 1kg", "Worldwide Foods", 1000, 1.59, None, None),
        "lidl": ("Golden Sun Wholegrain Brown Rice 1kg", "Golden Sun", 1000, 1.59, None, None),
        "tesco": ("Tesco Easy Cook Brown Rice 1kg", "Tesco", 1000, 1.89, None, None),
        "dunnes": ("Dunnes Stores Wholegrain Brown Rice 1kg", "Dunnes Stores", 1000, 1.99, None, None),
        "supervalu": ("SuperValu Wholegrain Brown Rice 1kg", "SuperValu", 1000, 2.09, None, None),
    },
    "pasta_integral": {
        "aldi": ("Cucina Wholewheat Penne Pasta 500g", "Cucina", 500, 0.89, None, None),
        "lidl": ("Combino Wholewheat Penne 500g", "Combino", 500, 0.89, None, None),
        "tesco": ("Tesco Wholewheat Penne Pasta 500g", "Tesco", 500, 1.15, None, None),
        "dunnes": ("Dunnes Stores Wholewheat Penne 500g", "Dunnes Stores", 500, 1.19, None, None),
        "supervalu": ("SuperValu Wholewheat Penne 500g", "SuperValu", 500, 1.29, None, None),
    },
    "pasta_sin_gluten": {
        "aldi": ("Has No Gluten Free Fusilli Pasta 500g", "Has No", 500, 1.49, None, None),
        "lidl": ("Just Free Gluten Free Fusilli 500g", "Just Free", 500, 1.49, None, None),
        "tesco": ("Tesco Free From Gluten Free Fusilli 500g", "Tesco Free From", 500, 1.79, None, None),
        "dunnes": ("Dunnes Stores Gluten Free Fusilli 500g", "Dunnes Stores", 500, 1.89, None, None),
        "supervalu": ("SuperValu Free From Fusilli Pasta 500g", "SuperValu", 500, 1.99, None, None),
    },
    "quinoa": {
        "aldi": ("Foodie Market Organic White Quinoa 300g", "Foodie Market", 300, 1.79, None, None),
        "lidl": ("Golden Sun Organic Quinoa 300g", "Golden Sun", 300, 1.75, None, None),
        "tesco": ("Tesco Organic Quinoa 300g", "Tesco", 300, 2.19, None, None),
        "dunnes": ("Dunnes Stores Wholefoods Quinoa 300g", "Dunnes Stores", 300, 2.29, None, None),
        "supervalu": ("SuperValu Organic Quinoa 300g", "SuperValu", 300, 2.49, None, None),
    },
    "cuscus": {
        "aldi": ("Worldwide Foods Wholewheat Couscous 500g", "Worldwide Foods", 500, 1.09, None, None),
        "lidl": ("Golden Sun Couscous 500g", "Golden Sun", 500, 1.09, None, None),
        "tesco": ("Tesco Couscous 500g", "Tesco", 500, 1.35, None, None),
        "dunnes": ("Dunnes Stores Couscous 500g", "Dunnes Stores", 500, 1.39, None, None),
        "supervalu": ("SuperValu Couscous 500g", "SuperValu", 500, 1.49, None, None),
    },

    # ==================== PANADERÍA Y CEREALES ====================
    "avena": {
        "aldi": ("Kavanagh's Organic Irish Porridge Oats 1kg", "Kavanagh's", 1000, 1.29, None, None),
        "lidl": ("Crownfield Irish Porridge Oats 1kg", "Crownfield", 1000, 1.25, None, None),
        "tesco": ("Tesco Irish Porridge Oats 1kg", "Tesco", 1000, 1.49, None, None),
        "dunnes": ("Dunnes Stores Irish Porridge Oats 1kg", "Dunnes Stores", 1000, 1.59, None, None),
        "supervalu": ("Flahavan's Progress Oatlets 1kg", "Flahavan's", 1000, 2.59, 2.00, "Real Rewards"),
    },
    "pan_integral": {
        "aldi": ("Ballymore Crust 100% Wholemeal Sliced Pan 800g", "Ballymore Crust", 800, 1.29, None, None),
        "lidl": ("Rowan Hill Bakery Wholemeal Sliced Pan 800g", "Rowan Hill", 800, 1.29, None, None),
        "tesco": ("Tesco 100% Wholemeal Sliced Pan 800g", "Tesco", 800, 1.55, None, None),
        "dunnes": ("Brennans Wholemeal Sliced Pan 800g", "Brennans", 800, 1.99, None, None),
        "supervalu": ("Brennans Be Good Wholemeal Pan 800g", "Brennans", 800, 2.09, None, None),
    },
    "pan_sin_gluten": {
        "aldi": ("Has No Gluten Free Seeded Loaf 400g", "Has No", 400, 2.49, None, None),
        "lidl": ("Just Free Gluten Free Brown Loaf 400g", "Just Free", 400, 2.49, None, None),
        "tesco": ("Tesco Free From Brown Seeded Loaf 400g", "Tesco Free From", 400, 2.89, None, None),
        "dunnes": ("Dunnes Stores Gluten Free Brown Loaf 400g", "Dunnes Stores", 400, 2.99, None, None),
        "supervalu": ("BFree Brown Seeded Gluten Free Loaf 400g", "BFree", 400, 3.49, None, None),
    },
    "tortillas_trigo": {
        "aldi": ("Village Bakery Wholemeal Tortilla Wraps 8 Pack", "Village Bakery", 8, 1.09, None, None),
        "lidl": ("Rowan Hill Wholemeal Tortilla Wraps 8 Pack", "Rowan Hill", 8, 1.09, None, None),
        "tesco": ("Tesco Wholemeal Tortilla Wraps 8 Pack", "Tesco", 8, 1.39, None, None),
        "dunnes": ("Dunnes Stores Wholemeal Wraps 8 Pack", "Dunnes Stores", 8, 1.49, None, None),
        "supervalu": ("SuperValu Wholemeal Tortilla Wraps 8 Pack", "SuperValu", 8, 1.59, None, None),
    },

    # ==================== DESPENSA, ACEITES Y SALSAS ====================
    "aceite_oliva": {
        "aldi": ("Solesta Extra Virgin Olive Oil 750ml", "Solesta", 750, 6.49, None, None),
        "lidl": ("Primadonna Extra Virgin Olive Oil 750ml", "Primadonna", 750, 6.49, 5.79, "Lidl Plus"),
        "tesco": ("Tesco Extra Virgin Olive Oil 750ml", "Tesco", 750, 7.49, 6.50, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Extra Virgin Olive Oil 750ml", "Dunnes Stores", 750, 7.69, None, None),
        "supervalu": ("SuperValu Extra Virgin Olive Oil 750ml", "SuperValu", 750, 7.99, None, None),
    },
    "tomate_triturado": {
        "aldi": ("Cucina Italian Chopped Tomatoes 400g", "Cucina", 400, 0.59, None, None),
        "lidl": ("Baresa Chopped Tomatoes 400g", "Baresa", 400, 0.59, None, None),
        "tesco": ("Tesco Italian Chopped Tomatoes 400g", "Tesco", 400, 0.75, None, None),
        "dunnes": ("Dunnes Stores Chopped Tomatoes 400g", "Dunnes Stores", 400, 0.79, None, None),
        "supervalu": ("SuperValu Italian Chopped Tomatoes 400g", "SuperValu", 400, 0.85, None, None),
    },
    "leche_coco": {
        "aldi": ("Asia Specialities Coconut Milk 400ml", "Asia Specialities", 400, 0.99, None, None),
        "lidl": ("Vitasia Coconut Milk 400ml", "Vitasia", 400, 0.99, None, None),
        "tesco": ("Tesco Coconut Milk 400ml", "Tesco", 400, 1.25, None, None),
        "dunnes": ("Dunnes Stores Coconut Milk 400ml", "Dunnes Stores", 400, 1.29, None, None),
        "supervalu": ("SuperValu Coconut Milk 400ml", "SuperValu", 400, 1.39, None, None),
    },
    "salsa_soja": {
        "aldi": ("Asia Specialities Light Soy Sauce 150ml", "Asia Specialities", 150, 0.85, None, None),
        "lidl": ("Vitasia Soy Sauce 150ml", "Vitasia", 150, 0.85, None, None),
        "tesco": ("Tesco Light Soy Sauce 150ml", "Tesco", 150, 1.09, None, None),
        "dunnes": ("Dunnes Stores Light Soy Sauce 150ml", "Dunnes Stores", 150, 1.15, None, None),
        "supervalu": ("Kikkoman Naturally Brewed Soy Sauce 150ml", "Kikkoman", 150, 2.29, None, None),
    },
    "caldo_verduras": {
        "aldi": ("Quixo Vegetable Stock Cubes 12 Pack", "Quixo", 12, 0.75, None, None),
        "lidl": ("Kania Vegetable Stock Cubes 12 Pack", "Kania", 12, 0.75, None, None),
        "tesco": ("Tesco Vegetable Stock Cubes 12 Pack", "Tesco", 12, 0.95, None, None),
        "dunnes": ("Dunnes Stores Vegetable Stock Cubes 12 Pack", "Dunnes Stores", 12, 1.05, None, None),
        "supervalu": ("Knorr Vegetable Stock Cubes 8 Pack", "Knorr", 8, 1.75, None, None),
    },
    "miel": {
        "aldi": ("Grandessa Clear Blossom Honey 340g", "Grandessa", 340, 1.69, None, None),
        "lidl": ("Maribel Clear Honey 340g", "Maribel", 340, 1.69, None, None),
        "tesco": ("Tesco Clear Honey 340g", "Tesco", 340, 2.15, None, None),
        "dunnes": ("Dunnes Stores Pure Clear Honey 340g", "Dunnes Stores", 340, 2.25, None, None),
        "supervalu": ("Boyne Valley Pure Clear Honey 340g", "Boyne Valley", 340, 2.89, None, None),
    },
    "especias_curry": {
        "aldi": ("Stonemill Mild Curry Powder 90g", "Stonemill", 90, 0.89, None, None),
        "lidl": ("Kania Mild Curry Powder 90g", "Kania", 90, 0.89, None, None),
        "tesco": ("Tesco Mild Curry Powder 90g", "Tesco", 90, 1.19, None, None),
        "dunnes": ("Dunnes Stores Mild Curry Powder 90g", "Dunnes Stores", 90, 1.25, None, None),
        "supervalu": ("Schwartz Mild Curry Powder 90g", "Schwartz", 90, 2.15, None, None),
    },
    "aceitunas": {
        "aldi": ("Solesta Pitted Green Olives 200g", "Solesta", 200, 1.19, None, None),
        "lidl": ("Baresa Pitted Green Olives 200g", "Baresa", 200, 1.19, None, None),
        "tesco": ("Tesco Pitted Green Olives 200g", "Tesco", 200, 1.49, None, None),
        "dunnes": ("Dunnes Stores Pitted Green Olives 200g", "Dunnes Stores", 200, 1.59, None, None),
        "supervalu": ("SuperValu Pitted Green Olives 200g", "SuperValu", 200, 1.69, None, None),
    },
    "pesto": {
        "aldi": ("Cucina Green Basil Pesto 190g", "Cucina", 190, 1.19, None, None),
        "lidl": ("Baresa Pesto Alla Genovese 190g", "Baresa", 190, 1.19, None, None),
        "tesco": ("Tesco Green Basil Pesto 190g", "Tesco", 190, 1.59, 1.25, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Green Basil Pesto 190g", "Dunnes Stores", 190, 1.69, None, None),
        "supervalu": ("Sacla Classic Basil Pesto 190g", "Sacla", 190, 2.79, 2.25, "Real Rewards"),
    },

    # ==================== FRUTOS SECOS Y SEMILLAS ====================
    "almendras": {
        "aldi": ("Foodie Market Whole Natural Almonds 200g", "Foodie Market", 200, 2.19, None, None),
        "lidl": ("Alesto Natural Almonds 200g", "Alesto", 200, 2.15, None, None),
        "tesco": ("Tesco Whole Almonds 200g", "Tesco", 200, 2.59, None, None),
        "dunnes": ("Dunnes Stores Whole Almonds 200g", "Dunnes Stores", 200, 2.69, None, None),
        "supervalu": ("Shamrock Whole Almonds 200g", "Shamrock", 200, 2.89, None, None),
    },
    "nueces": {
        "aldi": ("Foodie Market Walnut Halves 200g", "Foodie Market", 200, 2.39, None, None),
        "lidl": ("Alesto Walnut Halves 200g", "Alesto", 200, 2.35, None, None),
        "tesco": ("Tesco Walnut Halves 200g", "Tesco", 200, 2.79, None, None),
        "dunnes": ("Dunnes Stores Walnut Halves 200g", "Dunnes Stores", 200, 2.89, None, None),
        "supervalu": ("Shamrock Walnut Halves 200g", "Shamrock", 200, 3.09, None, None),
    },
    "crema_cacahuete": {
        "aldi": ("Foodie Market 100% Smooth Peanut Butter 340g", "Foodie Market", 340, 1.89, None, None),
        "lidl": ("Mister Choc 100% Peanut Butter 340g", "Mister Choc", 340, 1.89, None, None),
        "tesco": ("Tesco 100% Smooth Peanut Butter 340g", "Tesco", 340, 2.29, None, None),
        "dunnes": ("Dunnes Stores 100% Peanut Butter 340g", "Dunnes Stores", 340, 2.49, None, None),
        "supervalu": ("Kelkin 100% Smooth Peanut Butter 340g", "Kelkin", 340, 2.89, None, None),
    },
    "semillas_chia": {
        "aldi": ("Foodie Market Milled & Whole Chia Seeds 200g", "Foodie Market", 200, 1.69, None, None),
        "lidl": ("Alesto Organic Chia Seeds 200g", "Alesto", 200, 1.69, None, None),
        "tesco": ("Tesco Wholefoods Chia Seeds 200g", "Tesco", 200, 2.09, None, None),
        "dunnes": ("Dunnes Stores Wholefoods Chia Seeds 200g", "Dunnes Stores", 200, 2.19, None, None),
        "supervalu": ("SuperValu Organic Chia Seeds 200g", "SuperValu", 200, 2.39, None, None),
    },
    "semillas_calabaza": {
        "aldi": ("Foodie Market Pumpkin Seeds 200g", "Foodie Market", 200, 1.49, None, None),
        "lidl": ("Alesto Pumpkin Seeds 200g", "Alesto", 200, 1.49, None, None),
        "tesco": ("Tesco Pumpkin Seeds 200g", "Tesco", 200, 1.85, None, None),
        "dunnes": ("Dunnes Stores Wholefoods Pumpkin Seeds 200g", "Dunnes Stores", 200, 1.95, None, None),
        "supervalu": ("SuperValu Natural Pumpkin Seeds 200g", "SuperValu", 200, 2.09, None, None),
    },

    # ==================== CONGELADOS ====================
    "guisantes_congelados": {
        "aldi": ("Four Seasons Frozen Garden Peas 900g", "Four Seasons", 900, 1.19, None, None),
        "lidl": ("Freshona Frozen Garden Peas 900g", "Freshona", 900, 1.19, None, None),
        "tesco": ("Tesco Frozen Garden Peas 900g", "Tesco", 900, 1.49, None, None),
        "dunnes": ("Dunnes Stores Frozen Garden Peas 900g", "Dunnes Stores", 900, 1.59, None, None),
        "supervalu": ("Birds Eye Garden Peas 800g", "Birds Eye", 800, 2.49, 1.99, "Real Rewards"),
    },
    "frutos_rojos_congelados": {
        "aldi": ("Four Seasons Frozen Summer Fruits Mix 500g", "Four Seasons", 500, 2.29, None, None),
        "lidl": ("Green Grocer's Frozen Mixed Berries 500g", "Green Grocer's", 500, 2.25, None, None),
        "tesco": ("Tesco Frozen Mixed Berries 500g", "Tesco", 500, 2.79, 2.35, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Frozen Mixed Berries 500g", "Dunnes Stores", 500, 2.89, None, None),
        "supervalu": ("SuperValu Frozen Mixed Berries 500g", "SuperValu", 500, 3.09, None, None),
    },
    "edamame": {
        "aldi": ("Four Seasons Frozen Shelled Edamame Beans 400g", "Four Seasons", 400, 1.89, None, None),
        "lidl": ("Vitasia Frozen Edamame Soya Beans 400g", "Vitasia", 400, 1.89, None, None),
        "tesco": ("Tesco Frozen Edamame Soya Beans 400g", "Tesco", 400, 2.29, None, None),
        "dunnes": ("Dunnes Stores Frozen Edamame Beans 400g", "Dunnes Stores", 400, 2.45, None, None),
        "supervalu": ("SuperValu Frozen Edamame Beans 400g", "SuperValu", 400, 2.59, None, None),
    },
    "pavo_lonchas": {
        "aldi": ("Brannan's Cooked Turkey Breast Slices 150g", "Brannan's", 150, 1.79, None, None),
        "lidl": ("Glensallagh Wafer Thin Roast Turkey 150g", "Glensallagh", 150, 1.79, None, None),
        "tesco": ("Tesco Roast Turkey Breast Slices 150g", "Tesco", 150, 2.15, 1.85, "Clubcard Price"),
        "dunnes": ("Dunnes Stores Irish Roast Turkey Slices 150g", "Dunnes Stores", 150, 2.29, None, None),
        "supervalu": ("SuperValu Irish Roast Turkey Slices 150g", "SuperValu", 150, 2.39, None, None),
    },
    "mozzarella": {
        "aldi": ("Emporium Fresh Mozzarella Ball 125g", "Emporium", 125, 0.79, None, None),
        "lidl": ("Lovilio Fresh Mozzarella 125g", "Lovilio", 125, 0.79, None, None),
        "tesco": ("Tesco Italian Mozzarella 125g", "Tesco", 125, 0.95, None, None),
        "dunnes": ("Dunnes Stores Fresh Mozzarella 125g", "Dunnes Stores", 125, 1.05, None, None),
        "supervalu": ("SuperValu Fresh Mozzarella 125g", "SuperValu", 125, 1.15, None, None),
    },
    "tortitas_maiz": {
        "aldi": ("Savvy Salted Corn Cakes 130g", "Savvy", 130, 0.89, None, None),
        "lidl": ("Snack Day Salted Corn Cakes 130g", "Snack Day", 130, 0.89, None, None),
        "tesco": ("Tesco Salted Corn Cakes 130g", "Tesco", 130, 1.15, None, None),
        "dunnes": ("Dunnes Stores Corn Cakes 130g", "Dunnes Stores", 130, 1.25, None, None),
        "supervalu": ("Kelkin Corn Cakes 130g", "Kelkin", 130, 1.65, 1.35, "Real Rewards"),
    },
    "alubias_rojas": {
        "aldi": ("Four Seasons Red Kidney Beans 400g", "Four Seasons", 400, 0.55, None, None),
        "lidl": ("Freshona Red Kidney Beans 400g", "Freshona", 400, 0.55, None, None),
        "tesco": ("Tesco Red Kidney Beans in Water 400g", "Tesco", 400, 0.69, None, None),
        "dunnes": ("Dunnes Stores Red Kidney Beans 400g", "Dunnes Stores", 400, 0.75, None, None),
        "supervalu": ("SuperValu Red Kidney Beans 400g", "SuperValu", 400, 0.85, None, None),
    },
}


# Curated search queries & matching keywords for live supermarket connectors
CONNECTOR_SEARCH_TERMS: dict[str, list[str]] = {
    "platano": ["bananas", "banana"],
    "manzana": ["gala apples", "apples"],
    "arandanos": ["blueberries", "blueberry"],
    "fresas": ["strawberries", "irish strawberries"],
    "limon": ["lemons", "unwaxed lemons"],
    "aguacate": ["avocados", "avocado"],
    "tomate": ["salad tomatoes", "tomatoes"],
    "tomate_cherry": ["cherry tomatoes"],
    "cebolla": ["brown onions", "onions"],
    "ajo": ["garlic bulbs", "garlic"],
    "patata": ["rooster potatoes", "irish potatoes", "potatoes"],
    "boniato": ["sweet potatoes", "sweet potato"],
    "zanahoria": ["irish carrots", "carrots"],
    "espinacas": ["baby spinach", "spinach"],
    "brocoli": ["broccoli"],
    "calabacin": ["courgettes", "courgette"],
    "pimiento": ["mixed peppers", "red peppers", "sweet peppers"],
    "pepino": ["cucumber"],
    "lechuga": ["mixed salad leaves", "salad leaves", "bistro salad"],
    "champinones": ["chestnut mushrooms", "mushrooms"],
    "coliflor": ["cauliflower"],
    "judias_verdes": ["green beans", "fine green beans"],
    "pechuga_pollo": ["chicken breast fillets", "chicken breast"],
    "muslo_pollo": ["chicken thighs"],
    "pavo_picado": ["turkey mince", "lean turkey mince"],
    "ternera_picada": ["beef mince 5%", "lean beef mince", "steak mince"],
    "lomo_cerdo": ["pork loin steaks", "pork loin"],
    "salmon": ["salmon darnes", "salmon fillets"],
    "bacalao": ["cod fillets", "atlantic cod"],
    "atun_lata": ["tuna chunks in brine", "tuna chunks"],
    "gambas": ["king prawns", "peeled prawns"],
    "tofu": ["firm tofu", "organic tofu", "tofu"],
    "garbanzos": ["chickpeas in water", "chickpeas"],
    "lentejas": ["red split lentils", "lentils"],
    "alubias_negras": ["black beans"],
    "hummus": ["classic houmous", "houmous", "hummus"],
    "huevos": ["free range eggs", "irish eggs"],
    "leche": ["low fat milk", "semi-skimmed milk", "fresh milk"],
    "bebida_avena": ["oat drink", "oat milk"],
    "yogur_griego": ["greek style natural yogurt", "greek yogurt"],
    "yogur_soja": ["soya yogurt", "soya plain yogurt"],
    "queso_feta": ["greek feta", "feta cheese"],
    "queso_cheddar": ["mature cheddar", "irish cheddar"],
    "queso_cottage": ["cottage cheese"],
    "mantequilla": ["irish creamery butter", "irish butter", "kerrygold butter"],
    "arroz_basmati": ["basmati rice"],
    "arroz_integral": ["brown rice", "wholegrain rice"],
    "pasta_integral": ["wholewheat penne", "wholewheat pasta"],
    "pasta_sin_gluten": ["gluten free fusilli", "gluten free pasta"],
    "quinoa": ["quinoa"],
    "cuscus": ["couscous"],
    "avena": ["porridge oats", "irish oats", "oatlets"],
    "pan_integral": ["wholemeal sliced pan", "wholemeal bread"],
    "pan_sin_gluten": ["gluten free loaf", "gluten free bread"],
    "tortillas_trigo": ["wholemeal tortilla wraps", "tortilla wraps"],
    "aceite_oliva": ["extra virgin olive oil", "olive oil"],
    "tomate_triturado": ["chopped tomatoes"],
    "leche_coco": ["coconut milk"],
    "salsa_soja": ["soy sauce"],
    "caldo_verduras": ["vegetable stock cubes", "stock cubes"],
    "miel": ["clear honey", "blossom honey"],
    "especias_curry": ["mild curry powder", "curry powder"],
    "aceitunas": ["pitted green olives", "green olives"],
    "pesto": ["green basil pesto", "basil pesto", "pesto"],
    "almendras": ["whole almonds", "natural almonds"],
    "nueces": ["walnut halves", "walnuts"],
    "crema_cacahuete": ["100% peanut butter", "smooth peanut butter"],
    "semillas_chia": ["chia seeds"],
    "semillas_calabaza": ["pumpkin seeds"],
    "guisantes_congelados": ["frozen garden peas", "garden peas", "guisantes ultracongelados", "guisantes"],
    "frutos_rojos_congelados": ["frozen mixed berries", "summer fruits mix", "frutas del bosque", "frutos rojos"],
    "edamame": ["edamame beans", "edamame soya beans", "edamame"],
    "pavo_lonchas": ["roast turkey slices", "turkey breast slices", "sliced turkey"],
    "mozzarella": ["mozzarella", "fresh mozzarella"],
    "tortitas_maiz": ["corn cakes", "salted corn cakes"],
    "alubias_rojas": ["red kidney beans", "kidney beans"],
}

# Multilingual European grocery search & matching terms (ES, PT, FR, DE, IT)
EUROPE_SEARCH_TERMS: dict[str, list[str]] = {
    "platano": ["platano de canarias", "banana", "platanos", "banane", "bananen"],
    "manzana": ["manzana gala", "manzana royal gala", "manzanas", "maçã", "pommes", "apfel", "mele"],
    "arandanos": ["arandanos", "mirtilos", "myrtilles", "heidelbeeren", "mirtilli"],
    "fresas": ["freson", "fresas", "morangos", "fraises", "erdbeeren", "fragole"],
    "limon": ["limones", "limon", "limao", "citrons", "zitronen", "limoni"],
    "aguacate": ["aguacates", "aguacate", "abacate", "avocats", "avocado"],
    "tomate": ["tomate ensalada", "tomate rama", "tomates", "tomaten", "pomodori"],
    "tomate_cherry": ["tomate cherry", "tomates cherry", "tomates cerises", "cherrytomaten", "pomodorini"],
    "cebolla": ["cebollas", "cebolla", "cebola", "oignons", "zwiebeln", "cipolle"],
    "ajo": ["ajos", "ajo morado", "alho", "ail", "knoblauch", "aglio"],
    "patata": ["patatas", "patata", "batata", "pommes de terre", "kartoffeln", "patate"],
    "boniato": ["batata", "boniato", "batata doce", "patate douce", "susskartoffeln"],
    "zanahoria": ["zanahorias", "zanahoria", "cenoura", "carottes", "karotten", "carote"],
    "espinacas": ["espinaca baby", "espinacas", "espinafres", "epinards", "spinat", "spinaci"],
    "brocoli": ["brocoli", "brocolos", "brokkoli", "broccoli"],
    "calabacin": ["calabacin", "courgette", "zucchini", "curgete"],
    "pimiento": ["pimiento rojo", "pimientos", "pimento", "poivrons", "paprika", "peperoni"],
    "pepino": ["pepino", "concombre", "gurke", "cetrioli"],
    "lechuga": ["mezcla de brotes", "ensalada mezcla", "lechuga", "salade", "salatmix", "insalata"],
    "champinones": ["champinon", "champinones", "cogumelos", "champignons", "funghi"],
    "coliflor": ["coliflor", "couve flor", "chou fleur", "blumenkohl", "cavolfiore"],
    "judias_verdes": ["judia verde", "judias verdes", "feijao verde", "haricots verts", "grune bohnen", "fagiolini"],
    "pechuga_pollo": ["pechuga de pollo", "filetes pechuga de pollo", "peito de frango", "blanc de poulet", "hahnchenbrust", "petto di pollo"],
    "muslo_pollo": ["contramuslos de pollo", "muslos de pollo", "coxas de frango", "cuisses de poulet", "hahnchenschenkel", "cosce di pollo"],
    "pavo_picado": ["carne picada de pavo", "picada de pavo", "peru picado", "dinde", "putenhackfleisch", "macinato di tacchino"],
    "ternera_picada": ["carne picada de vacuno", "picada de ternera", "carne picada bovino", "boeuf hache", "rinderhackfleisch", "macinato di bovino"],
    "lomo_cerdo": ["lomo de cerdo", "filetes de lomo", "lombo de porco", "filet de porc", "schweinelachs", "lonza di maiale"],
    "salmon": ["salmon fresco", "rodajas de salmon", "lomos de salmon", "salmao", "pave de saumon", "lachsfilet", "filetto di salmone"],
    "bacalao": ["filetes de bacalao", "lomos de bacalao", "bacalhau", "cabillaud", "kabeljau", "merluzzo"],
    "atun_lata": ["atun claro al natural", "atun claro en aceite", "atum", "thon au naturel", "thunfisch", "tonno al naturale"],
    "gambas": ["gamba pelada", "langostino cocido", "camarao", "crevettes", "garnelen", "gamberi"],
    "tofu": ["tofu firme", "tofu ecologico", "tofu bio", "tofu natur"],
    "garbanzos": ["garbanzo cocido", "garbanzos cocidos", "grao de bico", "pois chiches", "kichererbsen", "ceci"],
    "lentejas": ["lenteja pardina", "lentejas", "lentilhas", "lentilles", "linsen", "lenticchie"],
    "alubias_negras": ["alubia negra", "frijoles negros", "feijao preto", "haricots noirs", "schwarze bohnen", "fagioli neri"],
    "hummus": ["hummus receta clasica", "hummus clasico", "houmous"],
    "huevos": ["huevos grandes", "huevos camperos", "huevos medianos", "ovos", "oeufs plein air", "freilandeier", "uova"],
    "leche": ["leche semidesnatada", "leche entera", "leche desnatada", "leite meio gordo", "lait demi ecreme", "frische milch", "latte parzialmente scremato"],
    "bebida_avena": ["bebida de avena", "leche de avena", "boisson avoine", "haferdrink", "bevanda avena"],
    "yogur_griego": ["yogur griego natural", "yogur natural estilo griego", "iogurte grego", "yaourt grec", "griechischer joghurt", "yogurt greco"],
    "yogur_soja": ["postre de soja", "yogur de soja", "soja natur"],
    "queso_feta": ["queso feta", "queso griego feta", "feta", "hirtenkase"],
    "queso_cheddar": ["queso cheddar", "cheddar curado", "cheddar"],
    "queso_cottage": ["queso cottage", "requeson", "korniger frischkase", "fiocchi di latte"],
    "mantequilla": ["mantequilla sin sal", "mantequilla tradicional", "manteiga", "beurre doux", "deutsche markenbutter", "burro"],
    "arroz_basmati": ["arroz basmati", "arroz redondo", "riz basmati", "basmatireis", "riso basmati"],
    "arroz_integral": ["arroz integral", "riz complet", "naturreis", "riso integrale"],
    "pasta_integral": ["macarron integral", "plumas integrales", "espagueti integral", "massa integral", "pates completes", "vollkornnudeln", "pasta integrale"],
    "pasta_sin_gluten": ["pasta sin gluten", "helice sin gluten", "macarron sin gluten", "pasta senza glutine"],
    "quinoa": ["quinoa blanca", "quinoa"],
    "cuscus": ["cuscus", "couscous", "semoule couscous"],
    "avena": ["copos de avena", "flocos de aveia", "flocons d avoine", "haferflocken", "fiocchi d avena"],
    "pan_integral": ["pan de molde 100% integral", "pan integral", "pao de forma integral", "pain de mie complet", "vollkorntoast", "pane integrale"],
    "pan_sin_gluten": ["pan de molde sin gluten", "pan sin gluten", "pane senza glutine"],
    "tortillas_trigo": ["tortillas de trigo", "tortillas integrales", "wraps"],
    "aceite_oliva": ["aceite de oliva virgen extra", "azeite virgem extra", "huile d olive vierge extra", "natives olivenol extra", "olio extravergine di oliva"],
    "tomate_triturado": ["tomate triturado", "polpa de tomate", "tomates concassees", "gehackte tomaten", "polpa di pomodoro"],
    "leche_coco": ["leche de coco", "leite de coco", "lait de coco", "kokosmilch", "latte di cocco"],
    "salsa_soja": ["salsa de soja", "molho de soja", "sauce soja", "sojasauce", "salsa di soia"],
    "caldo_verduras": ["caldo de verduras", "pastillas de caldo", "bouillon de legumes", "gemusebruhe", "dado vegetale"],
    "miel": ["miel de flores", "miel milflores", "mel", "miel", "blutenhonig", "miele"],
    "especias_curry": ["curry", "curry molido"],
    "aceitunas": ["aceitunas verdes sin hueso", "aceitunas manzanilla", "azeitonas", "olives vertes", "grune oliven", "olive verdi"],
    "pesto": ["salsa pesto", "pesto alla genovese", "pesto fresco"],
    "almendras": ["almendra natural", "almendras", "amendoa", "amandes", "mandeln", "mandorle"],
    "nueces": ["nuez natural", "nueces peladas", "nozes", "cerneaux de noix", "walnusse", "noci"],
    "crema_cacahuete": ["crema de cacahuete", "mantequilla de cacahuete", "manteiga de amendoim", "beurre de cacahuete", "erdnussbutter", "burro di arachidi"],
    "semillas_chia": ["semillas de chia", "sementes de chia", "graines de chia", "chiasamen", "semi di chia"],
    "semillas_calabaza": ["pipas de calabaza", "semillas de calabaza", "graines de courge", "kurbiskerne", "semi di zucca"],
    "pavo_lonchas": ["pechuga de pavo lonchas", "pavo en lonchas", "peru fatiado", "blanc de dinde", "putenbrust"],
    "mozzarella": ["mozzarella fresca", "queso mozzarella", "mozzarella"],
    "tortitas_maiz": ["tortitas de maiz", "galetes de milho", "galettes de mais", "maiswaffeln", "gallette di mais"],
    "alubias_rojas": ["alubias rojas", "frijoles rojos", "feijao encarnado", "haricots rouges", "kidneybohnen", "fagioli rossi"],
}


def build_reference_catalog() -> dict[StoreId, dict[str, StoreProductPrice]]:
    """Build validated reference catalog covering 100% of canonical ingredients x 52 European stores."""
    canonical_ids = {item.ingredient_id for item in CANONICAL_INGREDIENTS}
    missing = canonical_ids - set(_RAW_CATALOG.keys())
    if missing:
        raise RuntimeError(f"Reference catalog missing canonical ingredients: {sorted(missing)}")

    catalog: dict[StoreId, dict[str, StoreProductPrice]] = {
        sid: {} for sid in ALL_EUROPE_STORE_IDS
    }

    for meta in CANONICAL_INGREDIENTS:
        iid = meta.ingredient_id
        store_rows = _RAW_CATALOG[iid]
        tesco_ie_base = store_rows["tesco"]

        for store_id in ALL_EUROPE_STORE_IDS:
            spec = STORE_META_SPECS[store_id]
            if store_id in store_rows:
                product_name, brand, pack_size, price_eur, promo_price_eur, loyalty_label = store_rows[store_id]
            else:
                product_name, brand, pack_size, price_eur, promo_price_eur, loyalty_label = generate_store_catalog_row(
                    meta=meta,
                    store_spec=EUROPE_STORE_SPECS[store_id],
                    tesco_ie_base_row=tesco_ie_base,
                )

            effective_price = promo_price_eur if promo_price_eur is not None else price_eur
            unit_price_eur, unit_price_label = compute_unit_price(
                effective_price,
                pack_size,
                meta.default_unit,
                currency_symbol=spec.currency_symbol,
            )
            catalog[store_id][iid] = StoreProductPrice(
                ingredient_id=iid,
                store_id=store_id,
                country_code=spec.country_code,
                currency_symbol=spec.currency_symbol,
                product_name=product_name,
                brand=brand,
                pack_size=float(pack_size),
                pack_unit=meta.default_unit,
                price_eur=round(float(price_eur), 2),
                promo_price_eur=round(float(promo_price_eur), 2) if promo_price_eur is not None else None,
                loyalty_label=loyalty_label,
                unit_price_eur=unit_price_eur,
                unit_price_label=unit_price_label,
                source="reference",
                product_url=spec.website,
                updated_at=REFERENCE_CATALOG_UPDATED_AT,
            )

    return catalog


REFERENCE_CATALOG: dict[StoreId, dict[str, StoreProductPrice]] = build_reference_catalog()
