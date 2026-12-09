from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping, Optional

DEFAULT_CONFIDENCE_THRESHOLD = 0.7
DEFAULT_MODEL = "claude-3-5-sonnet-latest"
DEFAULT_STAGE_SECONDS = 6.5

_PROJECT_ROOT = Path(__file__).resolve().parents[1]
_DEFAULT_RULES_PATH = _PROJECT_ROOT / "rules" / "nl_rules_v1.json"
_DEFAULT_DB_PATH = _PROJECT_ROOT / "aipci.db"
_PERSONA_PATH = _PROJECT_ROOT / "persona" / "AIPCI_persona.md"


@dataclass(frozen=True)
class Settings:
    anthropic_api_key: Optional[str]
    model: Optional[str]
    confidence_threshold: float
    db_path: str
    rules_path: str
    persona_path: str
    offline: bool
    stage_seconds: float = DEFAULT_STAGE_SECONDS


def _as_bool(raw: Optional[str], default: bool = False) -> bool:
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _as_threshold(raw: Optional[str]) -> float:
    if raw is None or str(raw).strip() == "":
        return DEFAULT_CONFIDENCE_THRESHOLD
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError("AIPCI_CONFIDENCE_THRESHOLD must be a number") from exc
    if not 0.0 <= value <= 1.0:
        raise ValueError("AIPCI_CONFIDENCE_THRESHOLD must be between 0 and 1")
    return value


def _as_stage_seconds(raw: Optional[str]) -> float:
    if raw is None or str(raw).strip() == "":
        return DEFAULT_STAGE_SECONDS
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError("AIPCI_STAGE_SECONDS must be a number") from exc
    if not 0.0 <= value <= 10.0:
        raise ValueError("AIPCI_STAGE_SECONDS must be between 0 and 10")
    return value


def load_settings(environ: Optional[Mapping[str, str]] = None) -> Settings:
    if environ is None:
        try:
            from dotenv import load_dotenv

            load_dotenv(_PROJECT_ROOT / ".env")
        except Exception:
            pass
        environ = os.environ
    env = environ
    api_key = (env.get("ANTHROPIC_API_KEY") or "").strip() or None
    model = (env.get("AIPCI_MODEL") or "").strip() or None
    forced_offline = _as_bool(env.get("AIPCI_OFFLINE"))
    offline = forced_offline or api_key is None
    return Settings(
        anthropic_api_key=api_key,
        model=model,
        confidence_threshold=_as_threshold(env.get("AIPCI_CONFIDENCE_THRESHOLD")),
        db_path=(env.get("AIPCI_DB") or "").strip() or str(_DEFAULT_DB_PATH),
        rules_path=(env.get("AIPCI_RULES_PATH") or "").strip() or str(_DEFAULT_RULES_PATH),
        persona_path=str(_PERSONA_PATH),
        offline=offline,
        stage_seconds=_as_stage_seconds(env.get("AIPCI_STAGE_SECONDS")),
    )
