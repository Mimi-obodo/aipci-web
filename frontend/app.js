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

const RUN_STATE = {
  ready_for_review: ["Human review", "is-warn"],
  ready_no_gate: ["No gate needed", "is-ok"],
  approved: ["Approved", "is-ok"],
  rejected: ["Rejected", "is-bad"],
  escalated: ["Escalated", "is-warn"],
  blocked_schema: ["Blocked", "is-bad"],
  blocked_citation: ["Blocked", "is-bad"],
  blocked_no_rule: ["Blocked", "is-bad"],
};

const RUN_STAGES = [
  { ms: 5000, status: "Issue Analyser is reading the case" },
  { ms: 5000, status: "Processor is matching the rule" },
  { ms: 5000, status: "Validator is checking citations" },
];

const GATE_HANDOVER_MS = 500;
const TOTAL_RUN_MS = RUN_STAGES.reduce((total, stage) => total + stage.ms, 0);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  if (example.entity) $("#entity").value = example.entity;
  $("#period-year").value = String(example.year || 2026);
  $("#period-month").value = String(example.month || 1);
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
  const config = Object.assign({ headers: { "Content-Type": "application/json" } }, options);
  const response = await fetch(path, config);
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body && body.detail) detail = body.detail;
    } catch (err) {
      detail = await response.text();
    }
    throw new Error(detail || "Request failed");
  }
  if (response.status === 204) return null;
  return response.json();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function initPreloader() {
  const preloader = document.querySelector("#aipci-preloader");
  if (!preloader) return;
  document.documentElement.classList.add("preloader-active");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const text = document.querySelector("#aipci-preloader-text");
  const cursor = document.querySelector(".aipci-typing-cursor");
  const finish = () => {
    preloader.classList.add("is-done");
    document.documentElement.classList.remove("preloader-active");
  };
  if (reduce) {
    if (text) text.textContent = "A.I.P.C.I";
    window.setTimeout(finish, 100);
    return;
  }
  preloader.classList.add("is-typing");
  const value = "A.I.P.C.I";
  let index = 0;
  const typing = window.setInterval(() => {
    if (text) text.textContent = value.slice(0, index + 1);
    index += 1;
    if (index >= value.length) {
      window.clearInterval(typing);
      preloader.classList.remove("is-typing");
      if (cursor) cursor.classList.add("is-blinking");
      window.setTimeout(finish, 1200);
    }
  }, 65);
}

function setRunState(label, className) {
  const state = $("#run-state");
  if (!state) return;
  state.textContent = label;
  state.className = "run-state" + (className ? " " + className : "");
}

function setRunProgress(percent, status) {
  const fill = $("#run-progress");
  const value = Math.max(0, Math.min(100, percent));
  if (fill) fill.style.width = value + "%";
  const bar = document.querySelector(".run-progress");
  if (bar) bar.setAttribute("aria-valuenow", String(Math.round(value)));
  const text = $("#run-status");
  if (text && status !== undefined) text.textContent = status;
}

function updateRunState(data) {
  const config = RUN_STATE[data.status] || ["Done", ""];
  setRunState(config[0], config[1]);

  let message = "Case complete.";
  if (data.status === "ready_for_review") {
    message = "Decision ready. The human gate is waiting.";
  } else if (data.status === "ready_no_gate") {
    message = "Case complete. No gate was required.";
  } else if (data.status === "approved") {
    message = "Decision recorded. The audit log is updated.";
  } else if (data.status === "rejected") {
    message = "Rejected. The case is closed and the log is updated.";
  } else if (data.status === "escalated") {
    message = "A human must supply the missing information.";
  } else if (String(data.status).startsWith("blocked")) {
    message = "Blocked before release. Review the reason below.";
  }
  setRunProgress(100, message);
}

function initChrome() {
  const root = document.documentElement;
  const toggle = $("#theme-toggle");

  const syncTheme = () => {
    const dark = root.dataset.theme === "dark";
    if (toggle) {
      toggle.setAttribute("aria-pressed", dark ? "true" : "false");
      toggle.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#070B16" : "#F7F7FB");
  };

  if (toggle) {
    toggle.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("aipci-theme", root.dataset.theme);
      } catch (error) {
        /* storage can be unavailable */
      }
      syncTheme();
    });
    syncTheme();
  }

  const themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
  if (themeMedia.addEventListener) {
    themeMedia.addEventListener("change", (event) => {
      try {
        if (localStorage.getItem("aipci-theme")) return;
      } catch (error) {
        /* storage can be unavailable */
      }
      root.dataset.theme = event.matches ? "dark" : "light";
      syncTheme();
    });
  }

  const header = $("#site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  let closeMenu = () => {};
  const menu = $("#site-menu");
  const menuButton = $("#menu-button");
  if (menu && menuButton) {
    const setMenu = (open) => {
      menu.classList.toggle("is-open", open);
      menuButton.classList.toggle("is-open", open);
      menuButton.setAttribute("aria-expanded", open ? "true" : "false");
      menu.setAttribute("aria-hidden", open ? "false" : "true");
    };
    closeMenu = () => setMenu(false);
    menuButton.addEventListener("click", () => setMenu(!menu.classList.contains("is-open")));
    menu.querySelectorAll("a, button").forEach((item) => item.addEventListener("click", () => setMenu(false)));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setMenu(false);
    });
    document.addEventListener("click", (event) => {
      if (!menu.classList.contains("is-open")) return;
      if (menu.contains(event.target) || menuButton.contains(event.target)) return;
      setMenu(false);
    });
  }

  const guide = $("#how-to");
  if (guide) {
    const panel = guide.querySelector(".guide-panel");
    let lastFocus = null;
    const setGuide = (open) => {
      guide.classList.toggle("is-open", open);
      guide.setAttribute("aria-hidden", open ? "false" : "true");
      document.body.classList.toggle("guide-open", open);
      if (open) {
        lastFocus = document.activeElement;
        closeMenu();
        if (panel) panel.focus({ preventScroll: true });
      } else if (lastFocus && typeof lastFocus.focus === "function") {
        lastFocus.focus({ preventScroll: true });
        lastFocus = null;
      }
    };

    document.querySelectorAll("[data-guide-open]").forEach((trigger) => {
      trigger.addEventListener("click", (event) => {
        event.preventDefault();
        setGuide(true);
      });
    });
    guide.querySelectorAll("[data-guide-close]").forEach((closer) => {
      closer.addEventListener("click", () => setGuide(false));
    });
    document.addEventListener("keydown", (event) => {
      if (!guide.classList.contains("is-open")) return;
      if (event.key === "Escape") {
        setGuide(false);
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const focusable = Array.from(
        panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ).filter((node) => !node.disabled && node.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  const pageViews = () => Array.from(document.querySelectorAll("[data-page-view]"));
  const routeAliases = { check: "workspace", bb: "chat" };
  function showPage(name, options) {
    const opts = options || {};
    const views = pageViews();
    if (!views.length) return;
    const targetName = routeAliases[name] || name;
    const target = views.some((v) => v.dataset.pageView === targetName) ? targetName : "home";
    views.forEach((view) => { view.hidden = view.dataset.pageView !== target; });
    document.querySelectorAll("[data-page-target]").forEach((btn) => {
      const active = btn.dataset.pageTarget === target;
      btn.classList.toggle("is-active", active);
      if (btn.classList.contains("nav-link")) btn.setAttribute("aria-current", active ? "page" : "false");
    });
    if (opts.tab) switchTab(opts.tab);
    if (opts.scroll !== false) window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    const route = opts.route || (target === "chat" ? "bb" : target);
    try { history.replaceState(null, "", "#/" + route + (opts.tab ? "/" + opts.tab : "")); } catch (e) {}
  }
  document.querySelectorAll("[data-page-target]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      showPage(btn.dataset.pageTarget || "home", { tab: btn.dataset.tabTarget, route: btn.dataset.route });
    });
  });
  const hashToPage = { purpose:"purpose", how:"how", agents:"agents", sources:"sources", workspace:"workspace", check:"check", training:"training", akai:"akai", rubric:"rubric", chat:"chat", bb:"bb", adoption:"adoption", about:"about", academy:"academy", top:"home", home:"home", "training/akai":"akai", "training/rubric":"rubric" };
  function handleHash() {
    const raw = (location.hash || "#/home").replace(/^#\/?/, "");
    const route = raw;
    const [page, tab] = raw.split("/");
    if (hashToPage[route]) showPage(hashToPage[route], { scroll: false, route: route });
    else if (hashToPage[page]) showPage(hashToPage[page], { tab, scroll: false, route: route });
    else showPage("home", { scroll: false });
  }
  window.addEventListener("hashchange", handleHash);
  handleHash();
  window.setTimeout(handleHash, 0);
  document.querySelectorAll("[data-tab-target]:not([data-page-target])").forEach((link) => {
    link.addEventListener("click", (event) => {
      const tab = link.dataset.tabTarget;
      if (tab) { event.preventDefault(); showPage("workspace", { tab }); }
    });
  });
  document.querySelectorAll(".flip-card").forEach((card) => {
    card.addEventListener("click", (e) => { if (e.target.closest("a,button,input,select,textarea")) return; card.classList.toggle("is-flipped"); });
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); card.classList.toggle("is-flipped"); } });
  });

  const reveals = Array.from(document.querySelectorAll(".reveal"));
  if (reveals.length) {
    if (reduceMotion || !("IntersectionObserver" in window)) {
      reveals.forEach((item) => item.classList.add("in"));
    } else {
      reveals.forEach((item) => item.classList.add("reveal-ready"));
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("in");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12 }
      );
      reveals.forEach((item) => observer.observe(item));
    }
  }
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
    item.classList.remove("is-running", "is-done", "is-blocked", "is-handover");
  });
  const placeholders = {
    analyser: "Waiting for the case message.",
    processor: "Waiting for the Analyser handoff.",
    validator: "Waiting for the Processor handoff.",
    gate: "Waiting for Validator reasoning.",
  };
  Object.entries(placeholders).forEach(([name, text]) => {
    const output = $("#stage-output-" + name);
    if (output) output.textContent = text;
  });
}

function renderStageOutput(index, data) {
  const names = ["analyser", "processor", "validator", "gate"];
  const output = $("#stage-output-" + names[index]);
  if (!output || !data) return;
  output.innerHTML = "";
  const add = (tag, className, text) => output.appendChild(el(tag, className, text));

  if (index === 0) {
    const analyser = data.analyser || {};
    add("strong", null, analyser.status === "escalate" ? "Escalation output" : "Handoff payload to Processor");
    if (analyser.status === "escalate") {
      add("p", null, analyser.reason || "The Analyser stopped the case.");
      return;
    }
    add("p", "stage-handoff-note", "The Analyser passed these questions to the Processor:");
    const list = el("ul");
    (analyser.questions || []).forEach((question) => {
      const item = el("li");
      item.appendChild(el("strong", null, question.topic + " - "));
      item.appendChild(el("span", null, question.question + " (" + question.kind + ")"));
      list.appendChild(item);
    });
    output.appendChild(list);
    return;
  }

  if (index === 1) {
    const determinations = (data.processor && data.processor.determinations) || [];
    add("strong", null, "Processor output passed to Validator");
    const list = el("ul");
    determinations.forEach((determination) => {
      const item = el("li");
      item.appendChild(el("strong", null, determination.topic + ": "));
      item.appendChild(el("span", null, determination.answer));
      item.appendChild(el("small", "stage-meta", "Rules: " + ((determination.rule_ids || []).join(", ") || "none") + " | Confidence: " + Number(determination.confidence || 0).toFixed(2)));
      list.appendChild(item);
    });
    output.appendChild(list);
    return;
  }

  if (index === 2) {
    const validator = data.validator || {};
    add("strong", null, "Validator reasoning");
    add("p", null, "Status: " + (validator.status_label || validator.status || "unknown") + ". Confidence: " + Number(validator.confidence || 0).toFixed(2) + " against " + Number(validator.threshold || 0).toFixed(2) + ".");
    const list = el("ul");
    (validator.gate_results || []).forEach((gate) => {
      const item = el("li");
      item.appendChild(el("strong", null, gate.gate + ": "));
      item.appendChild(el("span", null, gate.outcome + " - " + gate.detail));
      list.appendChild(item);
    });
    output.appendChild(list);
    return;
  }

  const action = data.gate_action;
  add("strong", null, action ? "Human gate is open" : "Human gate not required");
  add("p", null, action ? "The Validator handed the decision to a named reviewer. Nothing is released automatically." : "The Validator found no pay-affecting gate.");
}

function shouldStopAfterStage(index, data) {
  if (!data) return false;
  if (index === 0) return Boolean(data.analyser && data.analyser.status === "escalate");
  if (index === 1) {
    const determinations = data.processor ? data.processor.determinations : [];
    return determinations.some((item) => item.status === "no rule found");
  }
  if (index === 2) {
    return !data.validator || String(data.validator.status).startsWith("blocked");
  }
  return false;
}

function stageCompletionStatus(index, stopped) {
  if (stopped) return "Case stopped. Showing the reason.";
  if (index === 0) return "Analyser handed the case to the Processor.";
  if (index === 1) return "Processor handed the case to the Validator.";
  return "Validator finished. Preparing the final output.";
}

async function runStepAnimation(getOutcome) {
  resetSteps();
  const items = Array.from(document.querySelectorAll("#steps li"));
  let elapsed = 0;
  let outcome = null;
  let outcomeError = null;
  const outcomePromise = getOutcome()
    .then((data) => {
      outcome = data;
    })
    .catch((err) => {
      outcomeError = err;
    });

  setRunProgress(0, "Starting the pipeline.");

  for (let index = 0; index < RUN_STAGES.length; index += 1) {
    const item = items[index];
    const stage = RUN_STAGES[index];
    item.classList.add("is-running");
    setRunProgress((elapsed / TOTAL_RUN_MS) * 100, stage.status);
    await wait(stage.ms);

    if (outcomeError) throw outcomeError;
    if (!outcome) await outcomePromise;
    if (outcomeError) throw outcomeError;

    elapsed += stage.ms;
    renderStageOutput(index, outcome);
    const stopped = shouldStopAfterStage(index, outcome);
    item.classList.remove("is-running");
    item.classList.add(stopped ? "is-blocked" : "is-done");
    setRunProgress(
      (elapsed / TOTAL_RUN_MS) * 100,
      stageCompletionStatus(index, stopped)
    );

    if (stopped) {
      items.slice(index + 1).forEach((next) => next.classList.add("is-blocked"));
      setRunProgress(100, "Case stopped. The final output explains why.");
      return outcome;
    }
  }

  if (!outcome) await outcomePromise;
  if (outcomeError) throw outcomeError;

  const gate = items[3];
  const needsGate = Boolean(outcome && outcome.gate_action);
  renderStageOutput(3, outcome);
  if (gate && needsGate) {
    gate.classList.add("is-handover");
    setRunProgress(100, "Three agents finished. Handing the final output to the human gate.");
    await wait(GATE_HANDOVER_MS);
  }

  setRunProgress(
    100,
    needsGate ? "Decision ready. The human gate is open." : "Decision ready. No human gate is needed."
  );
  return outcome;
}

function applyStepOutcome(data) {
  const items = Array.from(document.querySelectorAll("#steps li"));
  const analyser = items[0];
  const processor = items[1];
  const validator = items[2];
  const gate = items[3];

  resetSteps();
  if (!analyser || !processor || !validator) return;

  if (data.analyser && data.analyser.status === "escalate") {
    analyser.classList.add("is-blocked");
    processor.classList.add("is-blocked");
    validator.classList.add("is-blocked");
    if (gate) gate.classList.add("is-blocked");
    return;
  }
  analyser.classList.add("is-done");

  const determinations = data.processor ? data.processor.determinations : [];
  const hasNoRule = determinations.some((item) => item.status === "no rule found");
  if (hasNoRule) {
    processor.classList.add("is-blocked");
    validator.classList.add("is-blocked");
    if (gate) gate.classList.add("is-blocked");
    return;
  }
  processor.classList.add("is-done");

  if (!data.validator || String(data.validator.status).startsWith("blocked")) {
    validator.classList.add("is-blocked");
    if (gate) gate.classList.add("is-blocked");
    return;
  }
  validator.classList.add("is-done");

  if (gate) {
    gate.classList.add("is-done");
    if (data.gate_action) gate.classList.add("is-handover");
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
    action.status === "approved"
      ? "badge is-ok"
      : action.status === "rejected"
      ? "badge is-bad"
      : "badge is-warn";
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
    const confidence =
      entry.confidence != null ? " (confidence " + Number(entry.confidence).toFixed(2) + ")" : "";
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
  updateRunState(data);
}

function showWorkflowError(err) {
  $("#result").hidden = false;
  const banner = $("#status-banner");
  banner.className = "status is-bad";
  banner.textContent = "Request failed: " + err.message;
  resetSteps();
  document.querySelectorAll("#steps li").forEach((item) => item.classList.add("is-blocked"));
  setRunState("Error", "is-bad");
  setRunProgress(100, "Run failed. Check the case details and try again.");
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

function wireWorkspace() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  document.querySelectorAll("[data-tab-target]:not([data-page-target])").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const target = link.dataset.tabTarget;
      if (target) switchTab(target);
      const workspace = $("#workspace");
      if (workspace) {
        workspace.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
      try {
        history.replaceState(null, "", "#/workspace");
      } catch (error) {
        /* history can be unavailable */
      }
    });
  });

  const exampleSelect = $("#example");
  if (exampleSelect) {
    exampleSelect.addEventListener("change", (event) => {
      applyExample(event.target.value);
    });
  }
  applyExample("clean");


  const caseForm = $("#case-form");
  if (caseForm) {
    const updateCaseButton = () => {
      const sendButton = $("#run-button");
      if (sendButton) sendButton.disabled = !$("#entity").value.trim() || !$("#anomaly").value.trim();
    };
    ["entity", "anomaly", "period-year", "period-month", "classification", "jurisdiction"].forEach((id) => {
      const field = $("#" + id);
      if (field) field.addEventListener(field.tagName === "TEXTAREA" ? "input" : "change", updateCaseButton);
    });
    updateCaseButton();
    caseForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = $("#run-button");
      const originalLabel = button ? button.textContent : "";
      if (button) {
        button.disabled = true;
        button.classList.add("is-loading");
        button.textContent = "Processing...";
      }
      $("#result").hidden = true;
      setRunState("Running", "is-warn");
      setRunProgress(0, "Starting the pipeline.");

      const payload = {
        anomaly_description: $("#anomaly").value,
        entity: $("#entity").value,
        period_year: Number($("#period-year").value),
        period_month: Number($("#period-month").value),
        worker_classification: $("#classification").value,
        jurisdiction: $("#jurisdiction").value,
        changes_pay: $("#changes-pay").checked,
      };

      try {
        const request = api("/api/cases", {
          method: "POST",
          body: JSON.stringify(payload),
        });

        const data = await runStepAnimation(() => request);
        if (!data) throw new Error("No case result was returned.");

        currentCase = data;
        applyStepOutcome(data);
        renderCase(data);
        $("#result").scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      } catch (err) {
        showWorkflowError(err);
        $("#result").scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      } finally {
        if (button) {
          button.disabled = false;
          button.classList.remove("is-loading");
          button.textContent = originalLabel || "Run three agents";
        }
      }
    });
  }

  const verifyButton = $("#verify-log");
  if (verifyButton) {
    verifyButton.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      const out = $("#verify-result");
      try {
        const result = await api("/api/log/verify");
        if (result.ok) {
          out.textContent = "Log intact. " + result.entries + " entries verified.";
          out.className = "muted small is-ok";
        } else {
          out.textContent = "Tampering detected at entry " + result.broken_id + ". " + result.reason;
          out.className = "muted small is-bad";
        }
      } catch (err) {
        out.textContent = "Verify failed: " + err.message;
        out.className = "muted small is-bad";
      } finally {
        button.disabled = false;
      }
    });
  }

  const practiceForm = $("#practice-form");
  if (practiceForm) {
    practiceForm.addEventListener("submit", async (event) => {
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
  }

  const nextCase = $("#next-case");
  if (nextCase) {
    nextCase.addEventListener("click", async (event) => {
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
}

function init() {
  initPreloader();
  initChrome();
  wireWorkspace();
}

try {
  init();
} catch (err) {
  const banner = $("#status-banner");
  if (banner) {
    $("#result").hidden = false;
    banner.className = "status is-bad";
    banner.textContent = "Could not start the app: " + err.message;
    setRunState("Error", "is-bad");
    setRunProgress(100, "Startup failed. Reload the page.");
  }
  console.error(err);
}
