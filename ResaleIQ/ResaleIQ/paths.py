"""Lightweight project paths and constants (no heavy imports).

The API imports from here so the server does not have to load matplotlib,
seaborn or the full training pipeline at startup.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "datasets" / "raw"
PROCESSED_DIR = ROOT / "datasets" / "processed"
REPORTS_DIR = ROOT / "reports"
VISUALIZATIONS_DIR = ROOT / "visualizations"
MODELS_DIR = ROOT / "models"
TARGET = "normalized_used_price"
