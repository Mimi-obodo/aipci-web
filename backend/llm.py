from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Optional

from backend.config import DEFAULT_MODEL, Settings


def load_persona(path: str) -> str:
    try:
        return Path(path).read_text(encoding="utf-8")
    except OSError:
        return "You are AIPCI, an AI payroll compliance investigator and trainer."


_BASE_SYSTEM = (
    "You are AIPCI, an AI payroll compliance investigator and trainer for Dutch payroll. "
    "You help check payroll anomalies against illustrative statutory rules. "
    "You never give a final tax or pension figure as advice and you always send pay-affecting "
    "decisions to a human. Reply with JSON when asked for JSON. Do not use em dashes."
)


class LLMClient:
    """Thin Anthropic wrapper. When no key is set, every call returns None and
    the agents fall back to their deterministic offline mocks."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.persona = load_persona(settings.persona_path)
        self._client: Optional[Any] = None
        if not settings.offline and settings.anthropic_api_key:
            try:
                import anthropic

                self._client = anthropic.Anthropic(api_key=settings.anthropic_api_key)
            except Exception:
                self._client = None

    @property
    def available(self) -> bool:
        return self._client is not None

    @property
    def model(self) -> str:
        return self.settings.model or DEFAULT_MODEL

    def _system(self, role: str) -> str:
        return f"{_BASE_SYSTEM}\n\n{self.persona}\n\nCurrent role: {role}"

    def generate(self, role: str, prompt: str, max_tokens: int = 1200) -> Optional[str]:
        if not self.available:
            return None
        try:
            message = self._client.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=self._system(role),
                messages=[{"role": "user", "content": prompt}],
            )
            parts = []
            for block in message.content:
                text = getattr(block, "text", None)
                if text:
                    parts.append(text)
            text = "".join(parts).strip()
            return text or None
        except Exception:
            return None

    def generate_json(self, role: str, prompt: str, max_tokens: int = 1200) -> Optional[Any]:
        text = self.generate(role, prompt, max_tokens=max_tokens)
        if not text:
            return None
        return extract_json(text)


def extract_json(text: str) -> Optional[Any]:
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL | re.IGNORECASE)
    candidate = fenced.group(1) if fenced else text
    start = candidate.find("{")
    end = candidate.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    snippet = candidate[start : end + 1]
    try:
        return json.loads(snippet)
    except json.JSONDecodeError:
        return None
