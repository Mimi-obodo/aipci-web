# AIPCI: AI Payroll Compliance Investigator

A prototype web app for a final year thesis. It shows three payroll agents and a
human gate working on synthetic payroll cases across ten jurisdictions, and it
teaches the rules in a short training area. The agents run progressively for about
6, 5 and 3 seconds, with a visible handoff before the final output.

The FastAPI app runs fully offline with no API key. When an Anthropic key is set,
the agents call the Anthropic API and fall back to their offline behaviour if a
call fails. The static build is offline by default.

It is a research prototype with illustrative rules, not tax advice. A qualified
human makes every pay decision. It does not calculate final pay, submit a live
payroll run, or replace a current legal source.

## Live GitHub Pages version

The always-on version is served from `docs/` by GitHub Pages:

https://mimi-obodo.github.io/aipci-web/

It runs entirely in the browser. The three agents, the validator gates, the human
gate, the hash-chained audit log and the Tutor are implemented in
`docs/engine.js`. Audit entries, gate decisions and training progress are stored
in this browser's `localStorage`, so each visitor has a private demo. Use
"Reset demo data" to clear it. The page includes a built-in guide, a purpose
section, and a registry of free official sources.

The FastAPI server below is the reference implementation and the one the Python
tests cover. GitHub Pages cannot run Python, so the static build is what makes
the public site permanently live.

### Why a static build, itemized

| Blocker | Why it stops a Pages deploy | Solution in this repo |
| --- | --- | --- |
| FastAPI needs a Python server | Pages serves static files only | Public build drops the server and ports the logic to `docs/engine.js` |
| SQLite needs a writable filesystem | Pages has no writable backend | `localStorage` holds the audit log, gates and progress |
| A dev server can sleep or stop | No process runs on Pages | The static site needs no process, so it stays up |
| Absolute paths break on a project site | The site lives under `/aipci-web/` | All asset and rule paths are relative |
| API keys cannot be shipped to a browser | Anyone could read the key | Offline mode is the default; optional Cloudflare Worker proxy in `worker/` |
| Pay release must be enforced | A static page cannot enforce a server rule | The human gate is enforced in the browser engine: no approval, no release |

### Optional Anthropic proxy

The static site is offline by default. To enable model calls, deploy the Worker in
`worker/` to Cloudflare, set the `ANTHROPIC_API_KEY` secret, then put the Worker
URL in `docs/config.js`. The agents fall back to offline mocks if the Worker
fails.

### Publishing the static build

GitHub Pages serves the `docs/` folder on the `main` branch. Edit files in
`docs/`, commit, and push. Pages rebuilds automatically. The Python app in
`backend/` is not part of the Pages build.

## Official sources and connection policy

The public app links to free official references instead of scraping Google or
calling live payroll systems. The source registry includes:

- Belastingdienst payroll tax rates and wage tax brackets for 2026.
- The Belastingdienst payroll tax data specification for software developers.
- Belastingdienst open data and the Dutch government open data portal.
- UWV employer information.
- Nmbrs REST API and Deel API authentication documentation as read-only
  integration references.

The current connection policy is read and draft only. There is no live payroll
submission, no Google scraping, and no credential stored in the repository. Nmbrs
and Deel are not connected in this build. A future connector must use environment
variables or a secret manager, not committed files.

## What it does

- **Issue Analyser** breaks a payroll anomaly into precise questions across ten
  jurisdictions. It escalates instead of guessing when the jurisdiction or worker
  classification is missing or unsupported.
- **Processor** finds the matching rule, cites it, and drafts a determination. It
  marks each step as deterministic or interpretive. If no rule matches, it returns
  "no rule found" and the case is blocked.
- **Validator** checks four gates: schema, citations, confidence and the human
  gate. Low confidence routes the case to a human. Unknown rule ids block the case.
  The Validator never approves a pay change itself.
- **Human gate** holds any pay-affecting case until a named person approves or
  rejects it. The decision, reviewer, time and reason go into the audit log.
- **Tutor** gives lessons and practice cases. It scores what a trainee would check
  and what they would escalate, then shows the rule behind the answer.

The **Workflow** tab runs a case. The **Training** tab teaches and tests the rules.

## Quick start

Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

Open <http://localhost:8000>.

macOS or Linux:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

If PowerShell blocks the activate script, run
`Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first, or call the
interpreter directly: `.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload`.

## Offline mode

Offline mode is the default. With no `ANTHROPIC_API_KEY`, every agent uses a
deterministic mock and returns fixed, realistic answers. No network call is made.
You can see the mode at `GET /api/health`.

To force offline mode even when a key is set, use `AIPCI_OFFLINE=1`.

## Using the Anthropic API

1. Copy `.env.example` to `.env`.
2. Set `ANTHROPIC_API_KEY` to your key.
3. Set `AIPCI_MODEL` to a model you can access.
4. Restart the server.

The app loads `.env` at startup. You can also set the variables in your shell.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | blank | Enables the Anthropic API when set. Blank means offline. |
| `AIPCI_MODEL` | `claude-3-5-sonnet-latest` | Model name passed to the API. |
| `AIPCI_OFFLINE` | `0` | Set to `1` to force the deterministic mocks. |
| `AIPCI_CONFIDENCE_THRESHOLD` | `0.7` | Validator threshold. Below this, a case goes to a human. |
| `AIPCI_DB` | `aipci.db` | SQLite database path. |
| `AIPCI_RULES_PATH` | `rules/nl_rules_v1.json` | Rule store path. |

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest
```

The tests cover the required behaviour:

- The Validator rejects a determination with an unknown rule id.
- A low-confidence case is routed to human review.
- The gate blocks a pay-affecting case until a human approves.
- The audit hash chain verifies, and a changed row is detected.
- The Issue Analyser escalates when the jurisdiction is missing or unsupported.
- The Issue Analyser supports all ten listed jurisdictions.
- The Processor filters rules by jurisdiction and returns "no rule found" for an
  unmatched question.

## API routes

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/cases` | Run the three agents on a case. |
| GET | `/api/cases/{id}` | Read a case, its log entries and gate state. |
| POST | `/api/gate/{action_id}/approve` | Approve a pending gate action. |
| POST | `/api/gate/{action_id}/reject` | Reject a pending gate action. |
| GET | `/api/log/verify` | Verify the audit hash chain. |
| GET | `/api/log/entries` | List log entries, optionally by `case_id`. |
| GET | `/api/rules` | Read the illustrative rule store. |
| GET | `/api/health` | Health, offline mode and rule version. |
| GET | `/api/training/lessons` | List lessons and completion. |
| POST | `/api/training/lessons/{id}/complete` | Mark a lesson complete. |
| GET | `/api/training/next-case` | Get the next practice case. |
| POST | `/api/training/answer` | Score a practice answer. |
| GET | `/api/training/progress` | Read training progress. |

## Project layout

```
aipci-web/
  backend/
    main.py
    config.py
    db.py
    audit_log.py
    llm.py
    gate.py
    rules.py
    agents/
      issue_analyser.py
      processor.py
      validator.py
      tutor.py
  frontend/
    index.html
    app.js
    styles.css
  docs/                  # GitHub Pages build (static)
    index.html
    app.js
    engine.js
    config.js
    styles.css
    rules/
      nl_rules_v1.json
  worker/                # optional Cloudflare Worker for Anthropic
    worker.js
    wrangler.toml
  persona/
    AIPCI_persona.md
  rules/
    nl_rules_v1.json
  scripts/
    static_smoke.mjs
  tests/
  requirements.txt
  .env.example
  pytest.ini
```

## Rules and data

- `rules/nl_rules_v1.json` holds the illustrative rule store for ten
  jurisdictions. The filename is retained for compatibility. Each rule has an id,
  a topic, text, a source reference, a version date, a jurisdiction and a status
  of `illustrative, verify before use`.
- The store version is `aipci-multi-rules-v1` and contains 33 sample rules.
- Figures are placeholders such as `[bracket rate, to verify]`. Do not treat them
  as real tax percentages or thresholds.
- All cases are synthetic. Do not enter real personal data.
- The audit log stores hashes and metadata, not raw personal data.

## Design decisions

- **Plain HTML, CSS and JavaScript**. The FastAPI app serves the files directly.
  The GitHub Pages build is the same interface with the logic in `docs/engine.js`.
  No build step and no frontend framework.
- **SQLite** in the FastAPI app and **localStorage** in the static build. Both
  hold the audit log, case trails, gate actions and training progress.
- **Append-only audit log.** Rows are inserted, never updated. Each row stores the
  hash of the previous row, so a changed row breaks the chain and `Verify log`
  reports it.
- **Decimal money is out of scope.** This prototype does not calculate a final
  pay figure. The rules are illustrations with placeholders.
- **Human authority is unconditional.** No approval happens without a named human.

## Acceptance checklist

- [x] The app runs with no API key.
- [x] The Workflow tab runs a case through all three agents in about 14 seconds.
- [x] Agent one runs for 6 seconds, agent two for 5, and agent three for 3.
- [x] A case stops at the human gate.
- [x] Nothing changes pay without explicit human approval.
- [x] The log verifies, and a changed row is detected.
- [x] The Training tab produces a case, accepts an answer and gives feedback.
- [x] The app supports ten jurisdictions and filters rules by jurisdiction.
- [x] The Sources section links to free official Dutch references.
- [x] There are no live payroll writes or Google scraping.
- [x] The static build runs from `docs/` with no server.
- [x] The static engine passes its smoke test (`node scripts/static_smoke.mjs`).
- [x] GitHub Pages serves the static build from `/docs`.
- [x] All tests pass.
- [x] There are no em dashes in the user-facing text or this README.
