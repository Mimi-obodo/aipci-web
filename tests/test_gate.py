def test_gate_blocks_pay_affecting_case_until_approved(client):
    response = client.post(
        "/api/cases",
        json={
            "anomaly_description": "Gross pay changed after a contract change.",
            "worker_classification": "Employee",
            "jurisdiction": "Netherlands",
            "changes_pay": True,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready_for_review"

    action = data["gate_action"]
    assert action["status"] == "pending"
    assert action["pay_affecting"] is True

    approved = client.post(
        "/api/gate/" + action["id"] + "/approve",
        json={"reviewer": "Ada Reviewer", "rationale": "Checked the contract and rule."},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    fresh = client.get("/api/cases/" + data["case_id"]).json()
    assert fresh["gate_action"]["status"] == "approved"
    assert fresh["gate_action"]["reviewer"] == "Ada Reviewer"
    assert fresh["status"] == "approved"


def test_gate_can_only_be_decided_once(client):
    data = client.post(
        "/api/cases",
        json={
            "anomaly_description": "Net pay changed for one employee.",
            "worker_classification": "Employee",
            "jurisdiction": "Netherlands",
            "changes_pay": True,
        },
    ).json()
    action_id = data["gate_action"]["id"]

    first = client.post("/api/gate/" + action_id + "/reject", json={"reviewer": "Bo"})
    assert first.status_code == 200
    second = client.post("/api/gate/" + action_id + "/approve", json={"reviewer": "Bo"})
    assert second.status_code == 409
