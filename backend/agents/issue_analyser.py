from __future__ import annotations

from typing import Any

from backend.llm import LLMClient

SUPPORTED_JURISDICTIONS = {
    "netherlands": "Netherlands",
    "nederland": "Netherlands",
    "nl": "Netherlands",
    "the netherlands": "Netherlands",
    "holland": "Netherlands",
    "belgium": "Belgium",
    "be": "Belgium",
    "germany": "Germany",
    "de": "Germany",
    "france": "France",
    "fr": "France",
    "ireland": "Ireland",
    "ie": "Ireland",
    "italy": "Italy",
    "it": "Italy",
    "spain": "Spain",
    "es": "Spain",
    "poland": "Poland",
    "pl": "Poland",
    "sweden": "Sweden",
    "se": "Sweden",
    "united kingdom": "United Kingdom",
    "uk": "United Kingdom",
    "great britain": "United Kingdom",
    "gb": "United Kingdom",
}

SUPPORTED_JURISDICTION_NAMES = list(dict.fromkeys(SUPPORTED_JURISDICTIONS.values()))

UNRESOLVED_CLASSIFICATIONS = {
    "",
    "unclear",
    "unknown",
    "indeterminate",
    "missing",
    "not sure",
}


class IssueAnalyser:
    """Turns a payroll anomaly into precise questions. Escalates when the
    jurisdiction or worker classification is missing instead of guessing."""

    def __init__(self, llm: LLMClient | None = None) -> None:
        self.llm = llm

    def analyse(
        self,
        anomaly: str,
        classification: str,
        jurisdiction: str,
    ) -> dict[str, Any]:
        anomaly_text = (anomaly or "").strip()
        jurisdiction_text = (jurisdiction or "").strip()
        classification_text = (classification or "").strip()

        if not jurisdiction_text:
            return self._escalate(
                "Missing jurisdiction. The country decides which wage tax and pension "
                "rules apply, so this case cannot continue."
            )
        if jurisdiction_text.lower() not in SUPPORTED_JURISDICTIONS:
            supported = ", ".join(SUPPORTED_JURISDICTION_NAMES)
            return self._escalate(
                f"Jurisdiction '{jurisdiction_text}' is not in the 10-country rule set. "
                f"Supported jurisdictions: {supported}."
            )
        if classification_text.lower() in UNRESOLVED_CLASSIFICATIONS:
            return self._escalate(
                "Worker classification is unclear. The classification changes how wage "
                "tax is withheld, so a human must resolve it first."
            )
        if not anomaly_text:
            return self._escalate(
                "The anomaly description is empty. Describe what changed in the pay run."
            )

        if self.llm is not None and self.llm.available:
            generated = self._ask_model(anomaly_text, classification_text, jurisdiction_text)
            if generated:
                return {
                    "agent": "Issue Analyser",
                    "status": "ok",
                    "status_label": "Questions ready",
                    "reason": None,
                    "questions": generated,
                    "output_to": "Processor",
                    "source": "anthropic",
                }

        return {
            "agent": "Issue Analyser",
            "status": "ok",
            "status_label": "Questions ready",
            "reason": None,
            "questions": self._mock_questions(anomaly_text, classification_text),
            "output_to": "Processor",
            "source": "offline mock",
        }

    def _ask_model(
        self, anomaly: str, classification: str, jurisdiction: str
    ) -> list[dict[str, str]] | None:
        prompt = (
            "Split this payroll anomaly into separate questions. Return JSON only, "
            'as {"questions": [{"topic": "wage tax|pension|GDPR", "question": "...", '
            '"kind": "deterministic|interpretive"}]}. Use at most three questions. '
            "Mark arithmetic as deterministic and judgement as interpretive.\n\n"
            f"Jurisdiction: {jurisdiction}\nAnomaly: {anomaly}\n"
            f"Worker classification: {classification}"
        )
        data = self.llm.generate_json("Issue Analyser", prompt)
        if not isinstance(data, dict):
            return None
        raw_questions = data.get("questions")
        if not isinstance(raw_questions, list):
            return None
        cleaned: list[dict[str, str]] = []
        for item in raw_questions[:3]:
            if not isinstance(item, dict):
                continue
            topic = str(item.get("topic", "")).strip()
            question = str(item.get("question", "")).strip()
            kind = str(item.get("kind", "")).strip().lower()
            if not question or topic.lower() not in {"wage tax", "pension", "gdpr"}:
                continue
            if kind not in {"deterministic", "interpretive"}:
                kind = "interpretive"
            cleaned.append({"topic": topic, "question": question, "kind": kind})
        return cleaned or None

    def _escalate(self, reason: str) -> dict[str, Any]:
        return {
            "agent": "Issue Analyser",
            "status": "escalate",
            "status_label": "Escalated: missing jurisdiction or classification",
            "reason": reason,
            "questions": [],
            "output_to": None,
            "source": "rules",
        }

    def _mock_questions(self, anomaly: str, classification: str) -> list[dict[str, str]]:
        text = anomaly.lower()
        questions: list[dict[str, str]] = [
            {
                "topic": "wage tax",
                "question": "How is wage tax withheld on the gross pay in this case?",
                "kind": "deterministic",
            }
        ]

        if any(word in text for word in ["net", "credit", "take-home", "take home"]):
            questions.append(
                {
                    "topic": "wage tax",
                    "question": (
                        "How does the payroll tax credit change the amount withheld on net pay?"
                    ),
                    "kind": "deterministic",
                }
            )

        if any(word in text for word in ["pension", "contribution", "scheme", "pensioen"]):
            questions.append(
                {
                    "topic": "pension",
                    "question": (
                        "Should a sector pension contribution apply, and how is it split "
                        "between the employee and the employer?"
                    ),
                    "kind": "interpretive",
                }
            )

        if any(
            word in text
            for word in ["data", "gdpr", "privacy", "bsn", "iban", "record", "audit"]
        ):
            questions.append(
                {
                    "topic": "GDPR",
                    "question": (
                        "How should personal data be stored, and what may be kept in the audit trail?"
                    ),
                    "kind": "interpretive",
                }
            )

        if classification.lower() in {
            "contractor",
            "self-employed",
            "self employed",
            "freelancer",
            "zzp",
            "director",
            "director_major_shareholder",
        }:
            questions.append(
                {
                    "topic": "wage tax",
                    "question": (
                        "Does the worker classification change how this worker should be "
                        "treated for payroll?"
                    ),
                    "kind": "interpretive",
                }
            )

        if any(
            word in text
            for word in ["overtime", "bonus", "allowance", "expense", "travel"]
        ):
            questions.append(
                {
                    "topic": "allowances",
                    "question": (
                        "How should this allowance be treated for wage tax and payroll?"
                    ),
                    "kind": "interpretive",
                }
            )

        return questions
