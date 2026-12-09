const $ = (selector) => document.querySelector(selector);

const STATUS_CLASS = {
  ready_for_review: "is-ok",
  ready_no_gate: "is-ok",
  approved: "is-ok",
  escalated: "is-warn",
  blocked_schema: "is-bad",
  blocked_citation: "is-bad",
  blocked_no_rule: "is-bad",
  rejected: "is-bad",
};

let currentCase = null;
let currentPracticeId = null;
let trainingLoaded = false;
let rulesLoaded = false;
const rulesById = {};

const EXAMPLES = {
  clean: {
    anomaly:
      "Gross pay changed for one employee after a mid-month contract change. Net pay rose more than expected.",
    classification: "Employee",
    jurisdiction: "Netherlands",
    changesPay: true,
  },
  missing: {
    anomaly: "Gross pay changed for one employee after a contract change.",
    classification: "Employee",
    jurisdiction: "",
    changesPay: true,
  },
  low: {
    anomaly:
      "A worker was reclassified to contractor. No wage tax was withheld on the latest pay run.",
    classification: "Contractor",
    jurisdiction: "Netherlands",
    changesPay: true,
  },
  norule: {
    anomaly:
      "An overtime allowance was added to gross pay. The team wants to know how it is treated for wage tax.",
    classification: "Employee",
    jurisdiction: "Netherlands",
    changesPay: true,
  },
};

function applyExample(name) {
  const example = EXAMPLES[name] || EXAMPLES.clean;
  $("#anomaly").value = example.anomaly;
  $("#classification").value = example.classification;
  $("#jurisdiction").value = example.jurisdiction;
  $("#changes-pay").checked = example.changesPay;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function fmt(ts) {
  if (!ts) return "";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return String(ts);
  return date.toLocaleString();
}

async function api(path, options) {
  const method = (options && options.method) || "GET";
  let body = null;
  if (options && options.body) {
    body = JSON.parse(options.body);
  }
  return window.AIPCIEngine.handle(path, method, body);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  $("#workflow-page").hidden = name !== "workflow";
  $("#training-page").hidden = name !== "training";
  if (name === "training" && !trainingLoaded) {
    trainingLoaded = true;
    loadTraining().catch(showTrainingError);
  }
}

function resetSteps() {
  document.querySelectorAll("#steps li").forEach((item) => {
    item.classList.remove("is-running", "is-done", "is-blocked");
  });
}

async function runStepAnimation() {
  resetSteps();
  const items = Array.from(document.querySelectorAll("#steps li"));
  for (const item of items) {
    item.classList.add("is-running");
    await wait(280);
    item.classList.remove("is-running");
    item.classList.add("is-done");
  }
}

function applyStepOutcome(data) {
  const items = Array.from(document.querySelectorAll("#steps li"));
  const analyser = items[0];
  const processor = items[1];
  const validator = items[2];

  resetSteps();
  if (data.analyser && data.analyser.status === "escalate") {
    analyser.classList.add("is-blocked");
    return;
  }
  analyser.classList.add("is-done");

  const determinations = data.processor ? data.processor.determinations : [];
  const hasNoRule = determinations.some((item) => item.status === "no rule found");
  if (hasNoRule) {
    processor.classList.add("is-blocked");
  } else {
    processor.classList.add("is-done");
  }

  if (!data.validator) {
    validator.classList.add("is-blocked");
  } else if (data.validator.status.startsWith("blocked")) {
    validator.classList.add("is-blocked");
  } else {
    validator.classList.add("is-done");
  }
}

async function ensureRules() {
  if (rulesLoaded) return rulesById;
  const data = await api("/api/rules");
  data.rules.forEach((rule) => {
    rulesById[rule.id] = rule;
  });
  rulesLoaded = true;
  return rulesById;
}

async function showRule(ruleId, container) {
  await ensureRules();
  const rule = rulesById[ruleId];
  container.hidden = false;
  container.innerHTML = "";
  if (!rule) {
    container.appendChild(el("p", "muted", "Rule not found in the current rule store."));
    return;
  }
  container.appendChild(el("h3", null, rule.id + " - " + rule.topic));
  container.appendChild(el("p", null, rule.text));
  container.appendChild(el("p", "muted small", "Source: " + rule.source));
  container.appendChild(
    el("p", "muted small", "Version " + rule.version_date + " | " + rule.status)
  );
}

function renderStatus(data) {
  const banner = $("#status-banner");
  banner.className = "status " + (STATUS_CLASS[data.status] || "is-neutral");
  banner.textContent = data.status_label || data.status;
}

function renderEscalation(data) {
  const card = $("#escalation");
  if (data.analyser && data.analyser.status === "escalate") {
    card.hidden = false;
    $("#escalation-reason").textContent = data.analyser.reason || "A human must resolve this case.";
  } else {
    card.hidden = true;
    $("#escalation-reason").textContent = "";
  }
}

function renderDeterminations(data) {
  const card = $("#determinations-card");
  const wrap = $("#determinations");
  const detail = $("#rule-detail");
  wrap.innerHTML = "";
  detail.hidden = true;
  detail.innerHTML = "";

  if (!data.processor || !data.processor.determinations || !data.processor.determinations.length) {
    card.hidden = true;
    return;
  }
  card.hidden = false;

  data.processor.determinations.forEach((det) => {
    const item = el("article", "determination");
    const head = el("div", "determination-head");
    head.appendChild(el("h4", null, det.topic));
    const kindLabel = det.status === "no rule found" ? "No rule" : det.kind;
    const kindClass =
      det.status === "no rule found"
        ? "chip is-norule"
        : det.kind === "interpretive"
        ? "chip is-interpretive"
        : "chip";
    head.appendChild(el("span", kindClass, kindLabel));
    item.appendChild(head);

    item.appendChild(el("p", "question", det.question));
    item.appendChild(el("p", "answer", det.answer));

    const confidence = el("div", "confidence");
    const track = el("div", "confidence-track");
    const fill = el("div", "confidence-fill");
    const value = Number(det.confidence) || 0;
    fill.style.width = Math.max(0, Math.min(100, Math.round(value * 100))) + "%";
    if (value < 0.7) fill.classList.add("is-warn");
    track.appendChild(fill);
    confidence.appendChild(el("span", null, "Confidence " + value.toFixed(2)));
    confidence.appendChild(track);
    item.appendChild(confidence);

    const citations = el("div", "citations");
    citations.appendChild(el("span", "muted small", "Rules:"));
    if (det.rule_ids && det.rule_ids.length) {
      det.rule_ids.forEach((ruleId) => {
        const button = el("button", "citation", ruleId);
        button.type = "button";
        button.addEventListener("click", () => {
          showRule(ruleId, detail).catch((err) => {
            detail.hidden = false;
            detail.textContent = err.message;
          });
        });
        citations.appendChild(button);
      });
    } else {
      citations.appendChild(el("span", "badge is-bad", "Blocked"));
    }
    item.appendChild(citations);
    wrap.appendChild(item);
  });
}

function renderGate(data) {
  const panel = $("#gate-panel");
  const action = data.gate_action;
  panel.innerHTML = "";
  if (!action) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;

  const head = el("div", "card-head");
  head.appendChild(el("h3", null, "Human gate"));
  const badgeClass =
    action.status === "approved" ? "badge is-ok" : action.status === "rejected" ? "badge is-bad" : "badge is-warn";
  head.appendChild(el("span", badgeClass, action.status));
  panel.appendChild(head);

  panel.appendChild(
    el(
      "p",
      "muted",
      action.pay_affecting
        ? "This case changes pay. Nothing is released until a named human decides."
        : "This case needs a human review before it continues."
    )
  );

  if (action.status !== "pending") {
    const decision = el("div", "decision");
    decision.appendChild(
      el(
        "p",
        null,
        "Decision: " + action.status + " by " + (action.reviewer || "unknown") + " at " + fmt(action.decided_at)
      )
    );
    if (action.rationale) {
      decision.appendChild(el("p", "muted", "Reason: " + action.rationale));
    }
    panel.appendChild(decision);
    return;
  }

  const reviewerLabel = el("label", null, "Reviewer name");
  const reviewer = el("input");
  reviewer.type = "text";
  reviewer.id = "gate-reviewer";
  reviewer.value = "Trainee reviewer";
  reviewer.autocomplete = "name";
  reviewerLabel.appendChild(reviewer);
  panel.appendChild(reviewerLabel);

  const rationaleLabel = el("label", null, "Why (recorded in the log)");
  const rationale = el("textarea");
  rationale.id = "gate-rationale";
  rationale.rows = 2;
  rationale.placeholder = "e.g. Checked the contract and the cited wage tax rule. The change is correct.";
  rationaleLabel.appendChild(rationale);
  panel.appendChild(rationaleLabel);

  const actions = el("div", "gate-actions");
  const approve = el("button", "primary", "Approve");
  approve.type = "button";
  const reject = el("button", "danger", "Reject");
  reject.type = "button";

  const decide = async (kind, button) => {
    if (!currentCase || !currentCase.gate_action) return;
    const actionId = currentCase.gate_action.id;
    button.disabled = true;
    try {
      await api("/api/gate/" + actionId + "/" + kind, {
        method: "POST",
        body: JSON.stringify({
          reviewer: reviewer.value.trim(),
          rationale: rationale.value.trim(),
        }),
      });
      const fresh = await api("/api/cases/" + currentCase.case_id);
      currentCase = fresh;
      renderCase(fresh);
    } catch (err) {
      alert("Could not record the decision: " + err.message);
      button.disabled = false;
    }
  };

  approve.addEventListener("click", () => decide("approve", approve));
  reject.addEventListener("click", () => decide("reject", reject));
  actions.appendChild(approve);
  actions.appendChild(reject);
  panel.appendChild(actions);
}

function renderAudit(data) {
  const wrap = $("#audit-entries");
  wrap.innerHTML = "";
  const entries = data.audit || [];
  if (!entries.length) {
    wrap.appendChild(el("p", "muted small", "No log entries yet."));
    return;
  }
  entries.forEach((entry) => {
    const row = el("div", "audit-row");
    row.appendChild(el("span", "audit-time", fmt(entry.timestamp)));
    row.appendChild(el("span", "audit-agent", entry.agent));
    const confidence = entry.confidence != null ? " (confidence " + Number(entry.confidence).toFixed(2) + ")" : "";
    row.appendChild(el("span", "audit-disp", entry.disposition + confidence));
    row.appendChild(el("span", "audit-hash", "#" + entry.id + " " + String(entry.entry_hash || "").slice(0, 10)));
    wrap.appendChild(row);
  });

  const verifyResult = $("#verify-result");
  verifyResult.textContent = "";
  verifyResult.className = "muted small";
}

function renderCase(data) {
  $("#result").hidden = false;
  renderStatus(data);
  renderEscalation(data);
  renderDeterminations(data);
  renderGate(data);
  renderAudit(data);
}

function showWorkflowError(err) {
  $("#result").hidden = false;
  const banner = $("#status-banner");
  banner.className = "status is-bad";
  banner.textContent = "Request failed: " + err.message;
}

function renderProgress(progress) {
  const fill = $("#progress-fill");
  fill.style.width = Math.max(0, Math.min(100, progress.percent || 0)) + "%";
  $("#progress-text").textContent =
    progress.lessons_completed +
    " of " +
    progress.lessons_total +
    " lessons complete, " +
    progress.cases_passed +
    " of " +
    progress.cases_total +
    " cases passed.";
  const bar = document.querySelector(".progress");
  if (bar) bar.setAttribute("aria-valuenow", String(progress.percent || 0));
}

function renderLessons(lessons) {
  const wrap = $("#lessons");
  wrap.innerHTML = "";
  lessons.forEach((lesson) => {
    const card = el("article", "lesson" + (lesson.completed ? " is-complete" : ""));
    const head = el("div", "lesson-head");
    head.appendChild(el("h3", null, lesson.title));
    if (lesson.completed) head.appendChild(el("span", "badge is-ok", "Done"));
    card.appendChild(head);
    card.appendChild(el("p", null, lesson.body));

    if (!lesson.completed) {
      const button = el("button", "ghost small", "Mark complete");
      button.type = "button";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const res = await api("/api/training/lessons/" + lesson.id + "/complete", { method: "POST" });
          renderProgress(res.progress);
          const fresh = await api("/api/training/lessons");
          renderLessons(fresh.lessons);
        } catch (err) {
          alert("Could not mark the lesson complete: " + err.message);
          button.disabled = false;
        }
      });
      card.appendChild(button);
    }
    wrap.appendChild(card);
  });
}

function renderPractice(caseData) {
  currentPracticeId = caseData.id;
  const wrap = $("#practice-case");
  wrap.innerHTML = "";
  wrap.appendChild(el("h4", null, caseData.title + " (" + caseData.id + ")"));
  wrap.appendChild(el("p", null, caseData.worker));
  wrap.appendChild(el("p", "muted", caseData.anomaly));

  const meta = el("div", "practice-meta");
  meta.appendChild(el("span", null, caseData.classification));
  meta.appendChild(el("span", null, caseData.jurisdiction));
  if (caseData.attempts) meta.appendChild(el("span", null, "Attempts: " + caseData.attempts));
  wrap.appendChild(meta);

  $("#feedback").hidden = true;
  $("#feedback").innerHTML = "";
  $("#checks").value = "";
  $("#escalate").value = "";
}

function renderFeedback(result) {
  const box = $("#feedback");
  box.hidden = false;
  box.className = "feedback " + (result.passed ? "is-ok" : "is-warn");
  box.innerHTML = "";
  box.appendChild(el("h3", null, result.passed ? "Passed" : "Not yet"));
  box.appendChild(el("p", null, result.feedback));
  if (result.rule && result.rule.text) {
    const note = el("div", "rule-note");
    note.appendChild(el("strong", null, result.rule.id));
    note.appendChild(el("p", null, result.rule.text));
    box.appendChild(note);
  }
  if (result.explanation) {
    box.appendChild(el("p", "muted small", result.explanation));
  }
}

async function loadTraining() {
  const [lessonsData, progress, nextCase] = await Promise.all([
    api("/api/training/lessons"),
    api("/api/training/progress"),
    api("/api/training/next-case"),
  ]);
  renderProgress(progress);
  renderLessons(lessonsData.lessons);
  renderPractice(nextCase);
}

function showTrainingError(err) {
  $("#progress-text").textContent = "Could not load training: " + err.message;
}

async function init() {
  await window.AIPCIEngine.init();

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  $("#example").addEventListener("change", (event) => {
    applyExample(event.target.value);
  });
  applyExample("clean");

  const resetButton = $("#reset-demo");
  if (resetButton) {
    resetButton.addEventListener("click", () => {
      window.AIPCIEngine.reset();
      window.location.reload();
    });
  }

  $("#case-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("#run-button");
    button.disabled = true;
    $("#result").hidden = true;
    const payload = {
      anomaly_description: $("#anomaly").value,
      worker_classification: $("#classification").value,
      jurisdiction: $("#jurisdiction").value,
      changes_pay: $("#changes-pay").checked,
    };
    try {
      const request = api("/api/cases", { method: "POST", body: JSON.stringify(payload) });
      await runStepAnimation();
      const data = await request;
      currentCase = data;
      applyStepOutcome(data);
      renderCase(data);
      $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      showWorkflowError(err);
    } finally {
      button.disabled = false;
    }
  });

  $("#verify-log").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const out = $("#verify-result");
    try {
      const result = await api("/api/log/verify");
      if (result.ok) {
        out.textContent = "Log intact. " + result.entries + " entries verified.";
        out.className = "muted small is-ok";
      } else {
        out.textContent =
          "Tampering detected at entry " + result.broken_id + ". " + result.reason;
        out.className = "muted small is-bad";
      }
    } catch (err) {
      out.textContent = "Verify failed: " + err.message;
      out.className = "muted small is-bad";
    } finally {
      button.disabled = false;
    }
  });

  $("#practice-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentPracticeId) return;
    const button = $("#answer-button");
    button.disabled = true;
    try {
      const result = await api("/api/training/answer", {
        method: "POST",
        body: JSON.stringify({
          case_id: currentPracticeId,
          checks: $("#checks").value,
          escalate: $("#escalate").value,
        }),
      });
      renderFeedback(result);
      if (result.progress) renderProgress(result.progress);
    } catch (err) {
      alert("Could not get feedback: " + err.message);
    } finally {
      button.disabled = false;
    }
  });

  $("#next-case").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const caseData = await api("/api/training/next-case");
      renderPractice(caseData);
    } catch (err) {
      alert("Could not load the next case: " + err.message);
    } finally {
      button.disabled = false;
    }
  });
}

init().catch((err) => {
  const banner = $("#status-banner");
  if (banner) {
    $("#result").hidden = false;
    banner.className = "status is-bad";
    banner.textContent = "Could not start the app: " + err.message;
  }
  console.error(err);
});
