def test_health_reports_offline_without_a_key(client):
    data = client.get("/api/health").json()
    assert data["status"] == "ok"
    assert data["offline"] is True
    assert data["confidence_threshold"] == 0.7


def test_home_page_is_served(client):
    response = client.get("/")
    assert response.status_code == 200
    assert "AI Payroll Compliance Investigator" in response.text
    assert "Payroll decisions" in response.text
    assert "How to use" in response.text
    assert "Official sources" in response.text
    assert "Deel Global Payroll guidance" in response.text
    assert "developer.deel.com" not in response.text
    assert "Synthetic test data" not in response.text


def test_rules_endpoint_exposes_illustrative_status(client):
    data = client.get("/api/rules").json()
    assert data["rules"]
    assert len(data["jurisdictions"]) == 10
    assert "Belgium" in data["jurisdictions"]
    assert all(rule["status"].startswith("illustrative") for rule in data["rules"])


def test_escalated_case_stops_before_the_processor(client):
    response = client.post(
        "/api/cases",
        json={
            "anomaly_description": "Gross pay changed.",
            "worker_classification": "Employee",
            "jurisdiction": "",
            "changes_pay": True,
        },
    )
    data = response.json()
    assert data["status"] == "escalate"
    assert data["processor"] is None
    assert data["gate_action"] is None


def test_missing_case_returns_404(client):
    response = client.get("/api/cases/case_does_not_exist")
    assert response.status_code == 404


def test_unsupported_topic_blocks_the_case(client):
    data = client.post(
        "/api/cases",
        json={
            "anomaly_description": (
                "An overtime allowance was added to gross pay and needs a wage tax answer."
            ),
            "worker_classification": "Employee",
            "jurisdiction": "Netherlands",
            "changes_pay": True,
        },
    ).json()
    assert data["status"] == "blocked_no_rule"
    assert data["validator"]["disposition"] == "REFUSED"
    assert data["gate_action"] is None


def test_log_verifies_after_a_case_and_human_decision(client):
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
    client.post("/api/gate/" + action_id + "/approve", json={"reviewer": "Test Human"})

    result = client.get("/api/log/verify").json()
    assert result["ok"] is True
    assert result["entries"] >= 5

    entries = client.get("/api/log/entries", params={"case_id": data["case_id"]}).json()
    agents = [entry["agent"] for entry in entries["entries"]]
    assert "Issue Analyser" in agents
    assert "Processor" in agents
    assert "Validator" in agents
    assert "Human gate" in agents
