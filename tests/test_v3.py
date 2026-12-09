import pytest

from backend.config import load_settings
from backend.v3 import calculate_adoption, calculate_training


def test_stage_seconds_defaults_and_is_bounded():
    assert load_settings({}).stage_seconds == 5.0
    assert load_settings({"AIPCI_STAGE_SECONDS": "0"}).stage_seconds == 0.0
    assert load_settings({"AIPCI_STAGE_SECONDS": "10"}).stage_seconds == 10.0

    with pytest.raises(ValueError, match="between 0 and 10"):
        load_settings({"AIPCI_STAGE_SECONDS": "10.1"})


def test_synthetic_metrics_are_deterministic():
    training = calculate_training()
    assert training == {
        "attempts": 4,
        "passed": 3,
        "pass_rate": 0.75,
        "average_score": 0.75,
        "scenario_coverage": 3,
    }
    adoption = calculate_adoption(stage_seconds=4.25)
    assert adoption["active_users"] == 4
    assert adoption["estimated_stage_seconds"] == 4.25
    assert adoption["offline"] is True
    assert adoption["live_payroll_connection"] is False


def test_v3_routes_are_synthetic_and_offline(client):
    scenarios = client.get("/api/v3/scenarios")
    assert scenarios.status_code == 200
    assert scenarios.json()["scenarios"]
    assert scenarios.json()["source"] == "synthetic"

    assert client.get("/api/scenarios").json()["version"] == "v3"
    rubric = client.get("/api/training/rubric").json()
    assert rubric["rubric"]
    assert rubric["metrics"]["pass_rate"] == 0.75

    adoption = client.get("/api/v3/adoption").json()
    assert adoption["kpis"]["offline"] is True
    assert adoption["kpis"]["live_payroll_connection"] is False
    assert adoption["kpis"]["estimated_stage_seconds"] == 5.0
