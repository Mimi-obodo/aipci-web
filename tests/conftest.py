import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.config import Settings  # noqa: E402
from backend.main import create_app  # noqa: E402
from backend.rules import RuleStore  # noqa: E402


@pytest.fixture()
def rules_path() -> str:
    return str(ROOT / "rules" / "nl_rules_v1.json")


@pytest.fixture()
def settings(tmp_path: Path, rules_path: str) -> Settings:
    return Settings(
        anthropic_api_key=None,
        model=None,
        confidence_threshold=0.7,
        db_path=str(tmp_path / "test.db"),
        rules_path=rules_path,
        persona_path=str(ROOT / "persona" / "AIPCI_persona.md"),
        offline=True,
    )


@pytest.fixture()
def app(settings: Settings):
    return create_app(settings)


@pytest.fixture()
def client(app) -> TestClient:
    return TestClient(app)


@pytest.fixture()
def store(rules_path: str) -> RuleStore:
    return RuleStore.load(rules_path)
