from backend.agents.issue_analyser import IssueAnalyser


def test_issue_analyser_escalates_when_jurisdiction_missing():
    result = IssueAnalyser().analyse("Gross pay changed for one employee.", "Employee", "")
    assert result["status"] == "escalate"
    assert result["questions"] == []
    assert "jurisdiction" in result["reason"].lower()


def test_issue_analyser_escalates_for_uncovered_country():
    result = IssueAnalyser().analyse(
        "Gross pay changed for one employee.", "Employee", "Belgium"
    )
    assert result["status"] == "escalate"
    assert "Netherlands" in result["reason"]


def test_issue_analyser_builds_questions_for_a_clean_dutch_case():
    result = IssueAnalyser().analyse(
        "Gross pay and net pay changed after a contract change.",
        "Employee",
        "Netherlands",
    )
    assert result["status"] == "ok"
    assert result["questions"]
    assert result["source"] == "offline mock"
