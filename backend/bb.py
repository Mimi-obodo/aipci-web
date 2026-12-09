from __future__ import annotations

import html
import os
import re
import time
from datetime import date
from typing import Any, Optional

import httpx

from backend.llm import LLMClient

RETRIEVAL_DATE = date.today().isoformat()

SOURCES: dict[str, dict[str, Any]] = {
    "rates": {
        "title": "Belastingdienst payroll tax rates 2026",
        "url": "https://www.belastingdienst.nl/wps/wcm/connect/bldcontenten/belastingdienst/business/payroll_taxes/you_are_not_established_in_the_netherlands_are_you_required_to_withhold_payroll_taxes/when_you_are_going_to_withhold_payroll_taxes/calculating_payroll_taxes/rates/rates-2026/most-important-rates-amounts-percentages-2026",
        "retrieved": RETRIEVAL_DATE,
    },
    "table1": {
        "title": "Belastingdienst Table 1 wage tax brackets 2026",
        "url": "https://www.belastingdienst.nl/wps/wcm/connect/bldcontenten/belastingdienst/business/payroll_taxes/you_are_not_established_in_the_netherlands_are_you_required_to_withhold_payroll_taxes/when_you_are_going_to_withhold_payroll_taxes/calculating_payroll_taxes/rates/rates-2026/table-1-brackets-wage-tax-national-insurance-contributions-2026",
        "retrieved": RETRIEVAL_DATE,
    },
    "spec": {
        "title": "Belastingdienst payroll tax data specification 2026 (PDF)",
        "url": "https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/themaoverstijgend/brochures_en_publicaties/gegevensspecificaties-aangifte-loonheffingen",
        "retrieved": RETRIEVAL_DATE,
    },
    "open": {
        "title": "Belastingdienst open data",
        "url": "https://www.belastingdienst.nl/opendata",
        "retrieved": RETRIEVAL_DATE,
    },
    "data": {
        "title": "data.overheid.nl",
        "url": "https://data.overheid.nl/",
        "retrieved": RETRIEVAL_DATE,
    },
    "uwv": {
        "title": "UWV employer information",
        "url": "https://www.uwv.nl/",
        "retrieved": RETRIEVAL_DATE,
    },
    "nmbrs": {
        "title": "Nmbrs payroll platform guidance",
        "url": "https://developer.payroll.nmbrs.com/docs",
        "retrieved": RETRIEVAL_DATE,
    },
    "deel_docs": {
        "title": "Deel Global Payroll guidance",
        "url": "https://developer.deel.com/api/global-payroll/introduction",
        "public": False,
        "retrieved": RETRIEVAL_DATE,
    },
    "deel_changelog": {
        "title": "Deel Global Payroll guidance",
        "url": "https://developer.deel.com/api/global-payroll/introduction",
        "public": False,
        "retrieved": RETRIEVAL_DATE,
    },
    "akai": {
        "title": "Akai, a Deel company",
        "url": "https://www.akai.run/",
        "retrieved": RETRIEVAL_DATE,
    },
}

_LIVE_URLS = [
    ("deel_changelog", "https://developer.deel.com/api/global-payroll/introduction"),
    ("deel_docs", "https://developer.deel.com/api/global-payroll/introduction"),
    ("akai", "https://www.akai.run/"),
]

PII_PATTERNS = [
    re.compile(r"\b\d{9}\b"),
    re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b", re.IGNORECASE),
    re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.IGNORECASE),
    re.compile(r"\b(?:\+31|0)[\s-]?(?:\d[\s-]?){9}\b"),
]

INDIVIDUAL_PATTERNS = [
    re.compile(r"\bmy (net|gross|monthly|) ?pay\b", re.IGNORECASE),
    re.compile(r"\bmy salary\b", re.IGNORECASE),
    re.compile(r"\bpayslip\b", re.IGNORECASE),
    re.compile(r"\bunderpaid\b", re.IGNORECASE),
    re.compile(r"\boverpaid\b", re.IGNORECASE),
    re.compile(r"\bwrong pay\b", re.IGNORECASE),
    re.compile(r"\bcalculate (my|the) net\b", re.IGNORECASE),
    re.compile(r"\bemployee [a-z0-9]+\b", re.IGNORECASE),
    re.compile(r"\bspecific employee\b", re.IGNORECASE),
]

_CACHE: dict[str, tuple[float, Optional[str]]] = {}
_CACHE_SECONDS = 600

TOOLS_ANSWER = (
    "Dutch employers use several payroll tools. Common choices include Nmbrs, Loket.nl, AFAS, "
    "Visma, and larger enterprise suites such as SAP or Workday. Nmbrs and Loket.nl are often "
    "used for Dutch payroll processing, while AFAS and Visma are common in wider HR and finance "
    "stacks. I cannot confirm a single most used tool without a current market share source. "
    "Check the vendor and an independent survey before you cite a ranking."
)

DEEL_OFFLINE_ANSWER = (
    "Deel publishes product updates in its official Global Payroll changelog. Start the FastAPI server with an LLM "
    "key and network access, and BB will fetch the approved Deel guidance live. "
    "AIPCI does not hold Deel credentials and does not submit payroll."
)


def _strip_html(text: str) -> str:
    text = re.sub(r"<script.*?</script>", " ", text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"<style.*?</style>", " ", text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def fetch_public_text(url: str, limit: int = 6000) -> Optional[str]:
    now = time.time()
    cached = _CACHE.get(url)
    if cached and now - cached[0] < _CACHE_SECONDS:
        return cached[1]
    text: Optional[str] = None
    try:
        with httpx.Client(
            timeout=8.0,
            follow_redirects=True,
            headers={"User-Agent": "AIPCI/1.0 (read-only source fetcher)"},
        ) as client:
            response = client.get(url)
            response.raise_for_status()
            raw = response.text
            content_type = response.headers.get("content-type", "")
            if "html" in content_type.lower() or "<html" in raw[:500].lower():
                raw = _strip_html(raw)
            raw = raw.replace("\u2014", ",").replace("\u2013", "-")
            text = raw[:limit].strip() or None
    except Exception:
        text = None
    _CACHE[url] = (now, text)
    return text


def _live_context() -> tuple[str, list[dict[str, str]]]:
    parts: list[str] = []
    sources: list[dict[str, str]] = []
    for key, url in _LIVE_URLS:
        text = fetch_public_text(url)
        if not text:
            continue
        source = SOURCES[key]
        sources.append(source)
        parts.append(f"SOURCE: {source['title']} ({source['url']})\n{text[:3200]}")
    return "\n\n".join(parts), sources


def _generic_llm_answer(prompt: str) -> Optional[str]:
    endpoint = (os.environ.get("BB_LLM_API_URL") or "").strip()
    api_key = (os.environ.get("BB_LLM_API_KEY") or "").strip()
    model = (os.environ.get("BB_LLM_MODEL") or "gpt-4o-mini").strip()
    if not endpoint or not api_key:
        return None
    try:
        with httpx.Client(timeout=30.0) as client:
            response = client.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 700,
                    "temperature": 0.2,
                },
            )
            response.raise_for_status()
            data = response.json()
    except Exception:
        return None

    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        first = choices[0] or {}
        message_block = first.get("message") or {}
        content = message_block.get("content") if isinstance(message_block, dict) else None
        if isinstance(content, str) and content.strip():
            return content.strip()
    for key in ("answer", "output", "text", "content"):
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _akai_api_answer(message: str, context: str) -> Optional[str]:
    endpoint = (os.environ.get("AKAI_API_URL") or "").strip()
    api_key = (os.environ.get("AKAI_API_KEY") or "").strip()
    if not endpoint or not api_key:
        return None
    try:
        with httpx.Client(timeout=20.0) as client:
            response = client.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={"query": message, "input": message, "context": context},
            )
            response.raise_for_status()
            data = response.json()
    except Exception:
        return None

    for key in ("answer", "output", "text", "content", "message"):
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        first = choices[0] or {}
        message_block = first.get("message") or {}
        content = message_block.get("content") if isinstance(message_block, dict) else None
        if isinstance(content, str) and content.strip():
            return content.strip()
    return None


class BBChat:
    def __init__(self, llm: LLMClient) -> None:
        self.llm = llm

    @property
    def live(self) -> bool:
        return self.llm.available or bool((os.environ.get("BB_LLM_API_URL") or "").strip())

    def _refusal(self, text: str, sources: Optional[list[dict[str, str]]] = None) -> dict[str, Any]:
        return {
            "answer": text,
            "sources": sources or [],
            "handover": True,
            "live": self.live,
            "offline": not self.live,
            "retrieved": RETRIEVAL_DATE,
        }

    def answer(self, message: str, history: Optional[list[dict[str, str]]] = None) -> dict[str, Any]:
        text = (message or "").strip()
        if not text:
            return self._refusal(
                "Please ask a payroll process question. I cannot take personal data."
            )

        for pattern in PII_PATTERNS:
            if pattern.search(text):
                return self._refusal(
                    "Stop. I cannot take names, BSNs, IBANs, emails, or phone numbers. "
                    "I removed the message and did not save it. Please ask a process question without personal data."
                )

        for pattern in INDIVIDUAL_PATTERNS:
            if pattern.search(text):
                return self._refusal(
                    "I cannot decide or calculate an individual pay outcome. "
                    "I can explain the process, cite the official source, or hand the case to a named payroll specialist. "
                    "Do not paste names, BSNs, IBANs, or payslips.",
                    [SOURCES["rates"], SOURCES["table1"]],
                )

        lower = text.lower()
        wants_deel = "deel" in lower or "akai" in lower or "changelog" in lower
        wants_tools = any(
            word in lower
            for word in ["tool", "software", "system", "provider", "process payroll", "payroll platform"]
        )

        live_text = ""
        live_sources: list[dict[str, str]] = []
        online = not self.llm.settings.offline or bool((os.environ.get("BB_LLM_API_URL") or "").strip())
        if wants_deel:
            if online:
                live_text, live_sources = _live_context()
            if not live_sources:
                live_sources = [SOURCES["deel_changelog"], SOURCES["deel_docs"], SOURCES["akai"]]
        elif wants_tools:
            live_sources = [SOURCES["nmbrs"], SOURCES["deel_docs"], SOURCES["rates"]]
        else:
            live_sources = self._sources_for(lower)

        akai_answer = None
        if wants_deel and online:
            akai_answer = _akai_api_answer(text, live_text)
        if akai_answer:
            return {
                "answer": akai_answer,
                "sources": live_sources,
                "handover": False,
                "live": True,
                "offline": False,
                "retrieved": RETRIEVAL_DATE,
            }

        if self.live:
            prompt = self._prompt(text, history or [], live_text, live_sources)
            generated = None
            if self.llm.available:
                generated = self.llm.generate("Chat with BB", prompt, max_tokens=700)
            if not generated:
                generated = _generic_llm_answer(prompt)
            if generated:
                return {
                    "answer": generated,
                    "sources": live_sources,
                    "handover": self._needs_handover(lower),
                    "live": True,
                    "offline": False,
                    "retrieved": RETRIEVAL_DATE,
                }

        if wants_deel and live_text:
            headline = live_text[:1200]
            return {
                "answer": (
                    "I fetched the official Deel and Akai sources, but no language model key is set on this server. "
                    "Here is the live source text to check the latest update. "
                    + headline
                ),
                "sources": live_sources,
                "handover": False,
                "live": True,
                "offline": True,
                "retrieved": RETRIEVAL_DATE,
            }

        if wants_deel:
            return {
                "answer": DEEL_OFFLINE_ANSWER,
                "sources": live_sources,
                "handover": False,
                "live": False,
                "offline": True,
                "retrieved": RETRIEVAL_DATE,
            }

        if wants_tools:
            return {
                "answer": TOOLS_ANSWER,
                "sources": live_sources,
                "handover": False,
                "live": False,
                "offline": True,
                "retrieved": RETRIEVAL_DATE,
            }

        return {
            "answer": None,
            "sources": live_sources,
            "handover": False,
            "live": bool(live_sources),
            "offline": not self.live,
            "retrieved": RETRIEVAL_DATE,
        }

    def _needs_handover(self, lower: str) -> bool:
        return any(
            word in lower
            for word in ["individual", "specific", "decide", "approve", "reject", "pay change", "deel payroll"]
        )

    def _sources_for(self, lower: str) -> list[dict[str, str]]:
        keys: list[str] = []
        if any(word in lower for word in ["wage tax", "loonheffing", "withhold", "payroll tax"]):
            keys.extend(["rates", "table1"])
        if any(word in lower for word in ["bracket", "table 1", "rate", "percentage"]):
            keys.extend(["table1", "rates"])
        if any(word in lower for word in ["return", "aangifte", "field", "specification"]):
            keys.append("spec")
        if any(word in lower for word in ["uwv", "benefit", "insurance", "sickness"]):
            keys.append("uwv")
        if any(word in lower for word in ["open data", "dataset", "data.overheid"]):
            keys.extend(["open", "data"])
        if "nmbrs" in lower:
            keys.append("nmbrs")
        if any(word in lower for word in ["deel", "akai"]):
            keys.extend(["deel_docs", "deel_changelog", "akai"])
        if not keys:
            keys.extend(["rates", "table1", "spec"])
        return [SOURCES[key] for key in dict.fromkeys(keys)]

    def _prompt(
        self,
        message: str,
        history: list[dict[str, str]],
        live_text: str,
        sources: list[dict[str, str]],
    ) -> str:
        source_lines = "\n".join(
            f"- {source['title']} ({source['url']}), retrieved {source['retrieved']}"
            for source in sources
        )
        recent = "\n".join(
            f"{item.get('role', 'user')}: {str(item.get('content', ''))[:400]}"
            for item in history[-4:]
        )
        return (
            "You are BB, the assistant on the Chat with BB page of AIPCI. "
            "Answer Dutch payroll process questions and questions about Deel and Akai. "
            "Use short, direct answers, 2 to 5 sentences. "
            "Every factual claim must be traceable to the source list or the live context. "
            "Name the source and the retrieval date. "
            "If the context does not support an answer, say so and offer a handover to a person. "
            "Refuse individual pay decisions and personal data. "
            "For payroll tool questions, name common tools and say the most used depends on segment. Do not invent market share. "
            "For Deel updates, use the live Deel context and give the retrieval date. "
            "Do not use em dashes. "
            f"Today is {RETRIEVAL_DATE}.\n\n"
            f"Recent conversation:\n{recent or 'None'}\n\n"
            f"Sources:\n{source_lines}\n\n"
            f"Live context:\n{live_text or 'No live context was reachable.'}\n\n"
            f"User question:\n{message}"
        )
