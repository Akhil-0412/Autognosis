"""Vercel entry point. vercel.json rewrites /api/* to this function."""

import os
import sys

# The backend's modules import each other by bare name (agent, billing, ...),
# so its directory goes first on the path, ahead of any installed package.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ai_backend"))

from main import app  # noqa: E402,F401
