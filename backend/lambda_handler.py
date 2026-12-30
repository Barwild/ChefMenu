"""AWS Lambda entrypoint wrapping the ChefMenu FastAPI app via Mangum."""
from __future__ import annotations

import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Use writable /tmp/chefmenu storage inside AWS Lambda's read-only code bundle
os.environ.setdefault("VERCEL", "1")

from mangum import Mangum  # noqa: E402
from app.prices.service import get_price_service  # noqa: E402
from main import app  # noqa: E402

_mangum_handler = Mangum(app, lifespan="off")


def handler(event, context):
    """Handle both HTTP API Gateway requests and weekly EventBridge price-refresh events."""
    if isinstance(event, dict) and (
        event.get("source") == "aws.events"
        or event.get("detail-type") == "Scheduled Event"
    ):
        report = get_price_service().refresh_prices(force=True)
        return {
            "statusCode": 200,
            "body": f"Weekly price refresh completed at {report.refreshed_at} ({len(report.results)} stores)",
        }
    return _mangum_handler(event, context)
