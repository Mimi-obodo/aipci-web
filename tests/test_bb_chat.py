from __future__ import annotations


def test_bb_chat_answers_payroll_tools_offline(client) -> None:
    response = client.post(
        "/api/bb/chat",
        json={"message": "What tool is used to process payroll in the Netherlands?"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "Nmbrs" in data["answer"]
    assert data["offline"] is True
    assert any("nmbrs" in source["url"] for source in data["sources"])


def test_bb_chat_answers_deel_question_offline(client) -> None:
    response = client.post(
        "/api/bb/chat",
        json={"message": "What is the latest update at Deel I need to know?"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "changelog" in data["answer"].lower()
    assert any("deel" in source["url"] for source in data["sources"])


def test_bb_chat_stops_on_personal_identifier(client) -> None:
    response = client.post(
        "/api/bb/chat",
        json={"message": "My BSN is 123456789, can you check it?"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["handover"] is True
    assert "personal" in data["answer"].lower()


def test_bb_chat_refuses_individual_pay_decision(client) -> None:
    response = client.post(
        "/api/bb/chat",
        json={"message": "Why is my net pay wrong this month?"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["handover"] is True
    assert "individual" in data["answer"].lower()
