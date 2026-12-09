from backend.agents.processor import Processor


def test_processor_returns_no_rule_found_for_unmatched_question(store):
    result = Processor(store).process(
        [
            {
                "topic": "wage tax",
                "question": "What about the moon?",
                "kind": "deterministic",
            }
        ]
    )
    determination = result["determinations"][0]
    assert determination["status"] == "no rule found"
    assert determination["rule_ids"] == []
    assert determination["confidence"] == 0.0


def test_processor_cites_a_rule_for_a_matched_question(store):
    result = Processor(store).process(
        [
            {
                "topic": "wage tax",
                "question": "How is wage tax withheld on the gross pay?",
                "kind": "deterministic",
            }
        ]
    )
    determination = result["determinations"][0]
    assert determination["status"] == "ok"
    assert "WT-001" in determination["rule_ids"]
    assert determination["kind"] == "deterministic"


def test_processor_filters_rules_by_jurisdiction(store):
    result = Processor(store).process(
        [
            {
                "topic": "wage tax",
                "question": "How is wage tax withheld on the gross pay?",
                "kind": "deterministic",
            }
        ],
        "Belgium",
    )
    determination = result["determinations"][0]
    assert determination["status"] == "ok"
    assert determination["rule_ids"][0].startswith("BE-")


def test_processor_does_not_cross_jurisdictions(store):
    result = Processor(store).process(
        [
            {
                "topic": "wage tax",
                "question": "How does loonheffing apply?",
                "kind": "deterministic",
            }
        ],
        "Belgium",
    )
    determination = result["determinations"][0]
    assert determination["status"] == "no rule found"
