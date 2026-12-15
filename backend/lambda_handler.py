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
from main import app  # noqa: E402

handler = Mangum(app, lifespan="off")
