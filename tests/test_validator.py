from backend.agents.validator import Validator


def make_determination(**overrides):
    determination = {
        "topic": "wage tax",
        "question": "How is wage tax withheld on the gross pay?",
        "kind": "deterministic",
        "answer": "Wage tax is withheld in bands.",
        "rule_ids": ["WT-001"],
        "confidence": 0.95,
        "status": "ok",
    }
    determination.update(overrides)
    return determination


def test_validator_rejects_unknown_rule_id(store):
    validator = Validator(store, threshold=0.7)
    result = validator.evaluate(
        [make_determination(rule_ids=["NO-SUCH-RULE"])], True, "Employee"
    )
    assert result["status"] == "blocked_citation"
    assert result["disposition"] == "REFUSED"
    assert result["gate_results"][1]["outcome"] == "fail"


def test_low_confidence_routes_to_human_review(store):
    validator = Validator(store, threshold=0.7)
    result = validator.evaluate([make_determination(confidence=0.4)], True, "Employee")
    assert result["status"] == "ready_for_review"
    assert result["disposition"] == "AWAITING_HUMAN_REVIEW"
    assert result["gate_results"][2]["outcome"] == "review"
