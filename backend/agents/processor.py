from __future__ import annotations

from typing import Any

from backend.llm import LLMClient
from backend.rules import ANSWERS, RULE_CONFIDENCE, RuleStore

NO_RULE_ANSWER = (
    "No rule found for this question. The case is blocked and a human must review it "
    "before anything changes."
)


class Processor:
    """Finds the rule that matches a question and drafts a determination with a
    citation. Marks each step as deterministic (arithmetic) or interpretive
    (judgement). Returns no rule found instead of guessing."""

    def __init__(self, store: RuleStore, llm: LLMClient | None = None) -> None:
        self.store = store
        self.llm = llm

    def process(
        self, questions: list[dict[str, Any]], jurisdiction: str | None = None
    ) -> dict[str, Any]:
        determinations: list[dict[str, Any]] = []
        used_model = False

        for question in questions:
            topic = str(question.get("topic", "")).strip()
            prompt_text = str(question.get("question", "")).strip()
            requested_kind = str(question.get("kind", "interpretive")).strip().lower()
            matches = self.store.match(topic, prompt_text, jurisdiction)

            if not matches:
                determinations.append(
                    {
                        "topic": topic,
                        "question": prompt_text,
                        "kind": requested_kind or "interpretive",
                        "answer": NO_RULE_ANSWER,
                        "rule_ids": [],
                        "confidence": 0.0,
                        "status": "no rule found",
                    }
                )
                continue

            primary = matches[0]
            rule_ids = [rule["id"] for rule in matches]
            all_deterministic = all(bool(rule.get("deterministic")) for rule in matches)
            kind = (
                "deterministic"
                if requested_kind == "deterministic" and all_deterministic
                else "interpretive"
            )
            if primary.get("confidence") is not None:
                confidence = float(primary["confidence"])
            else:
                confidence = RULE_CONFIDENCE.get(primary["id"], 0.75)
            answer = (
                primary.get("answer")
                or ANSWERS.get(primary["id"])
                or primary.get("text", "")
            )

            if (
                kind == "interpretive"
                and self.llm is not None
                and self.llm.available
            ):
                drafted = self._draft_answer(prompt_text, primary)
                if drafted:
                    answer = drafted
                    used_model = True

            determinations.append(
                {
                    "topic": topic,
                    "question": prompt_text,
                    "kind": kind,
                    "answer": answer,
                    "rule_ids": rule_ids,
                    "confidence": confidence,
                    "status": "ok",
                }
            )

        return {
            "agent": "Processor",
            "input_from": "Issue Analyser.questions",
            "determinations": determinations,
            "source": "anthropic" if used_model else "offline mock",
        }

    def _draft_answer(self, question: str, rule: dict[str, Any]) -> str | None:
        prompt = (
            "Draft one short determination for this payroll question. Use only the rule "
            "below, keep every placeholder such as [to verify] intact, and do not give a "
            "final tax figure. Do not use em dashes.\n\n"
            f"Question: {question}\n"
            f"Rule id: {rule['id']}\nRule text: {rule.get('text', '')}\n"
            f"Rule source: {rule.get('source', '')}"
        )
        text = self.llm.generate("Processor", prompt, max_tokens=400) if self.llm else None
        return text.strip() if text else None
