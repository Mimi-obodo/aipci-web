from backend.agents.issue_analyser import IssueAnalyser


def test_issue_analyser_escalates_when_jurisdiction_missing():
    result = IssueAnalyser().analyse("Gross pay changed for one employee.", "Employee", "")
    assert result["status"] == "escalate"
    assert result["questions"] == []
    assert "jurisdiction" in result["reason"].lower()


def test_issue_analyser_escalates_for_uncovered_country():
    result = IssueAnalyser().analyse(
        "Gross pay changed for one employee.", "Employee", "United States"
    )
    assert result["status"] == "escalate"
    assert "10-country" in result["reason"]


def test_issue_analyser_supports_ten_jurisdictions():
    countries = [
        "Netherlands",
        "Belgium",
        "Germany",
        "France",
        "Ireland",
        "Italy",
        "Spain",
        "Poland",
        "Sweden",
        "United Kingdom",
    ]
    for country in countries:
        result = IssueAnalyser().analyse(
            "Gross pay changed for one employee.", "Employee", country
        )
        assert result["status"] == "ok", country


def test_issue_analyser_builds_questions_for_a_clean_dutch_case():
    result = IssueAnalyser().analyse(
        "Gross pay and net pay changed after a contract change.",
        "Employee",
        "Netherlands",
    )
    assert result["status"] == "ok"
    assert result["questions"]
    assert result["source"] == "offline mock"
