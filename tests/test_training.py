def test_training_produces_case_accepts_answer_and_scores_it(client):
    lessons = client.get("/api/training/lessons").json()
    assert lessons["lessons"]

    case = client.get("/api/training/next-case").json()
    assert case["id"]
    assert "checks" not in case
    assert "escalate" not in case

    answer = client.post(
        "/api/training/answer",
        json={
            "case_id": case["id"],
            "checks": (
                "Check gross pay against the contract, then check wage tax withheld. "
                "Compare net pay and the payroll tax credit."
            ),
            "escalate": "Any pension contribution goes to a human.",
        },
    )
    assert answer.status_code == 200
    body = answer.json()
    assert body["passed"] is True
    assert body["rule"]["id"]
    assert "progress" in body


def test_completing_a_lesson_updates_progress(client):
    response = client.post("/api/training/lessons/L1/complete")
    assert response.status_code == 200
    assert response.json()["progress"]["lessons_completed"] == 1


def test_unknown_lesson_returns_404(client):
    response = client.post("/api/training/lessons/NOPE/complete")
    assert response.status_code == 404
