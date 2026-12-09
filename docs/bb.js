(function () {
  "use strict";

  var RETRIEVAL_DATE = "2026-12-09";
  var HISTORY = [];

  var SOURCES = {
    rates: {
      title: "Belastingdienst payroll tax rates 2026",
      url: "https://www.belastingdienst.nl/wps/wcm/connect/bldcontenten/belastingdienst/business/payroll_taxes/you_are_not_established_in_the_netherlands_are_you_required_to_withhold_payroll_taxes/when_you_are_going_to_withhold_payroll_taxes/calculating_payroll_taxes/rates/rates-2026/most-important-rates-amounts-percentages-2026",
      retrieved: RETRIEVAL_DATE,
    },
    table1: {
      title: "Belastingdienst Table 1 wage tax brackets 2026",
      url: "https://www.belastingdienst.nl/wps/wcm/connect/bldcontenten/belastingdienst/business/payroll_taxes/you_are_not_established_in_the_netherlands_are_you_required_to_withhold_payroll_taxes/when_you_are_going_to_withhold_payroll_taxes/calculating_payroll_taxes/rates/rates-2026/table-1-brackets-wage-tax-national-insurance-contributions-2026",
      retrieved: RETRIEVAL_DATE,
    },
    spec: {
      title: "Belastingdienst payroll tax data specification 2026 (PDF)",
      url: "https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/themaoverstijgend/brochures_en_publicaties/gegevensspecificaties-aangifte-loonheffingen",
      retrieved: RETRIEVAL_DATE,
    },
    open: {
      title: "Belastingdienst open data",
      url: "https://www.belastingdienst.nl/opendata",
      retrieved: RETRIEVAL_DATE,
    },
    data: {
      title: "data.overheid.nl",
      url: "https://data.overheid.nl/",
      retrieved: RETRIEVAL_DATE,
    },
    uwv: {
      title: "UWV employer information",
      url: "https://www.uwv.nl/",
      retrieved: RETRIEVAL_DATE,
    },
    nmbrs: {
      title: "Nmbrs payroll platform guidance",
      url: "",
      public: false,
      retrieved: RETRIEVAL_DATE,
    },
    deel_docs: {
      title: "Deel Global Payroll guidance",
      url: "",
      public: false,
      retrieved: RETRIEVAL_DATE,
    },
    deel_changelog: {
      title: "Deel Global Payroll guidance",
      url: "",
      public: false,
      retrieved: RETRIEVAL_DATE,
    },
    akai: {
      title: "Akai, a Deel company",
      url: "https://www.akai.run/",
      retrieved: RETRIEVAL_DATE,
    },
  };

  var TRAINING_TYPES = [
    {
      id: "rule",
      label: "Rule reading",
      blurb: "Read the rule, its version, and its condition before you touch pay.",
      path: [
        "Open the rule by id and version.",
        "Read the condition and the exception out loud.",
        "Check the source date against the pay period.",
        "Name what would change the outcome.",
        "Send any pay-changing step to a named human.",
      ],
    },
    {
      id: "evidence",
      label: "Evidence triage",
      blurb: "Separate what the case proves from what it only assumes.",
      path: [
        "List the facts that are written down.",
        "Mark each fact as evidence, estimate, or missing.",
        "Ask for the missing document before any calculation.",
        "Stop if the classification or jurisdiction is blank.",
        "Hand the evidence list to the reviewer.",
      ],
    },
    {
      id: "classification",
      label: "Worker classification",
      blurb: "Test employee or contractor before you apply a withholding rule.",
      path: [
        "Read the contract, the control test, and the pay pattern.",
        "Check the Dutch classification guidance.",
        "Do not infer status from a job title.",
        "Escalate a mixed or unclear case.",
        "Record the reason for the handover.",
      ],
    },
    {
      id: "source",
      label: "Source verification",
      blurb: "A rule without a dated source is not an answer.",
      path: [
        "Open the cited source in a new tab.",
        "Confirm the year and the pay period.",
        "Check that the quote supports the exact claim.",
        "Record the retrieval date.",
        "Block the answer if the source is missing.",
      ],
    },
    {
      id: "escalation",
      label: "Escalation",
      blurb: "Name the missing fact and the person who must supply it.",
      path: [
        "Name the missing fact in one sentence.",
        "Explain why the case cannot continue.",
        "Choose the right specialist role.",
        "Write the handover note.",
        "Wait for the named human before release.",
      ],
    },
    {
      id: "handover",
      label: "Human handover",
      blurb: "End every pay-changing case at a named reviewer.",
      path: [
        "Summarise the case and the proposed change.",
        "Attach the rule, the source, and the confidence.",
        "Show the verification checklist.",
        "Ask the reviewer for approve or reject.",
        "Record the decision in the audit log.",
      ],
    },
  ];

  var KB = [
    {
      id: "greeting",
      keys: ["hello", "hey", "what can you do", "help me"],
      answer:
        "Hi. I can explain Dutch payroll processes, teach a short safety check, answer source questions, or help you practise the Akai path. What would you like to explore?",
      sources: [],
      handover: false,
    },
    {
      id: "teach",
      keys: ["teach me", "lesson", "explain the check", "quiz me"],
      answer:
        "Let us practise one safe habit. Start with the jurisdiction, worker classification, pay impact, and dated source. If one is missing, stop and escalate instead of guessing.",
      sources: ["rates", "uwv"],
      handover: true,
    },
    {
      id: "sickness",
      keys: ["sickness allowance", "sick leave", "sickness", "illness"],
      answer:
        "For sickness questions, start with the employer guidance from UWV and verify the worker situation and period. BB can explain the process, but a person must decide any individual benefit or pay outcome.",
      sources: ["uwv"],
      handover: true,
    },
    {
      id: "maternity",
      keys: ["maternity leave", "maternity", "parental leave"],
      answer:
        "For maternity or parental leave, check the current UWV guidance and the employer process for the relevant period. BB explains the public process only and does not decide an individual's benefit or pay.",
      sources: ["uwv"],
      handover: true,
    },
    {
      id: "tools",
      keys: [
        "what tool",
        "which tool",
        "payroll software",
        "payroll system",
        "payroll platform",
        "payroll provider",
        "process payroll",
        "used to process payroll",
      ],
      answer:
        "Dutch employers use several payroll tools. Common choices include Nmbrs, Loket.nl, AFAS, Visma, and larger enterprise suites such as SAP or Workday. Nmbrs and Loket.nl are often used for Dutch payroll processing, while AFAS and Visma are common in wider HR and finance stacks. I cannot confirm a single most used tool without a current market share source. Check the vendor and an independent survey before you cite a ranking.",
      sources: ["nmbrs", "deel_docs", "rates"],
      handover: false,
    },
    {
      id: "deel",
      keys: ["deel", "changelog", "latest update", "new engine", "engine"],
      answer:
        "Deel publishes product updates in its official Global Payroll changelog. When the FastAPI backend is running, BB can read the approved guidance and summarise the latest update. On the static site, BB uses the local source summary. AIPCI does not hold Deel credentials or submit payroll.",
      sources: ["deel_changelog", "deel_docs", "akai"],
      handover: false,
    },
    {
      id: "akai",
      keys: ["akai"],
      answer:
        "Akai is a Deel company that builds agentic workflows for business operations, including HR and payroll. It is designed for reviewable, human-approved runs. AIPCI uses Akai as a read-only source and does not use it as a payroll write path.",
      sources: ["akai", "deel_docs"],
      handover: false,
    },
    {
      id: "wage-tax",
      keys: ["wage tax", "loonheffing", "withhold", "withholding", "payroll tax"],
      answer:
        "Dutch payroll tax is withheld by the employer on wages. The amount depends on the employee situation and the Table 1 bracket. AIPCI explains the process and cites the official rate page and bracket table. It does not calculate an individual net pay. A pay-changing case goes to a named human.",
      sources: ["rates", "table1"],
      handover: true,
    },
    {
      id: "brackets",
      keys: ["bracket", "table 1", "rate", "percentage", "tariff"],
      answer:
        "Table 1 sets the wage tax and national insurance brackets for 2026. Use the bracket that matches the employee situation for the pay period. AIPCI quotes the official table and stops before any individual calculation.",
      sources: ["table1", "rates"],
      handover: true,
    },
    {
      id: "spec",
      keys: ["data specification", "aangifte", "return", "field", "message", "file"],
      answer:
        "The Belastingdienst payroll tax data specification lists the fields and messages for a Dutch payroll tax return. Use it to check required fields, codes, and the period before you draft a return. AIPCI treats it as a read-only reference.",
      sources: ["spec"],
      handover: false,
    },
    {
      id: "open-data",
      keys: ["open data", "dataset", "data.overheid", "overheid"],
      answer:
        "Belastingdienst open data and data.overheid.nl publish free public datasets. They are reference material, not a live payroll connection. Check the dataset licence and the period before you use a value.",
      sources: ["open", "data"],
      handover: false,
    },
    {
      id: "uwv",
      keys: ["uwv", "employee insurance", "benefit", "sickness", "disability"],
      answer:
        "UWV publishes employer guidance on employee insurance, benefits, and employer obligations. Use the UWV page for the process question, and keep the final pay decision with a named human.",
      sources: ["uwv"],
      handover: true,
    },
    {
      id: "nmbrs",
      keys: ["nmbrs", "api", "payroll run", "connector", "oauth"],
      answer:
        "Nmbrs publishes payroll platform guidance. This build does not hold Nmbrs credentials, does not connect to a payroll system, and does not submit a run. It uses the guidance as a read-only reference.",
      sources: ["nmbrs"],
      handover: true,
    },
    {
      id: "sources",
      keys: ["source", "citation", "reference", "where did"],
      answer:
        "BB answers from official Belastingdienst pages, Belastingdienst open data, UWV guidance, Deel Global Payroll guidance, and Akai. Every factual answer lists the source and the retrieval date. If no source matches, BB refuses and offers a handover.",
      sources: ["rates", "table1", "spec", "open", "data", "uwv", "nmbrs", "deel_docs", "deel_changelog", "akai"],
      handover: false,
    },
  ];

  var QUICK = [
    { label: "Wage tax withholding", question: "How is wage tax withheld on Dutch payroll?" },
    { label: "2026 brackets", question: "How do the Table 1 brackets work for 2026?" },
    { label: "Payroll tools in NL", question: "What tool is used to process payroll in the Netherlands?" },
    { label: "Latest Deel update", question: "What is the latest update at Deel I need to know?" },
    { label: "Nmbrs API", question: "Is Nmbrs connected to this app?" },
  ];

  var PII_PATTERNS = [
    /\b\d{9}\b/,
    /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/i,
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
    /\b(?:\+31|0)[\s-]?(?:\d[\s-]?){9}\b/,
  ];

  var INDIVIDUAL_PATTERNS = [
    /\bmy (net|gross|monthly|) ?pay\b/i,
    /\bmy salary\b/i,
    /\bpayslip\b/i,
    /\bunderpaid\b/i,
    /\boverpaid\b/i,
    /\bwrong pay\b/i,
    /\bcalculate (my|the) net\b/i,
    /\bemployee [a-z0-9]+\b/i,
    /\bspecific employee\b/i,
    /\bthis person'?s pay\b/i,
  ];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function prettyDate(value) {
    var date = new Date(value + "T12:00:00");
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }

  function normalizeSources(list) {
    return (list || [])
      .map(function (item) {
        return typeof item === "string" ? SOURCES[item] : item;
      })
      .filter(function (item) {
        return item && item.title && (item.url || item.public === false);
      });
  }

  function setSourceStatus(text) {
    var node = document.querySelector("#bb-source-status");
    if (node) node.textContent = text;
  }

  function pushHistory(role, content) {
    HISTORY.push({ role: role, content: content });
    if (HISTORY.length > 8) HISTORY.shift();
  }

  function cleanReply(text) {
    return String(text || "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^\s{0,3}#{1,6}\s*/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/^\s*[-*+]\s+/gm, "")
      .replace(/^\s*>\s?/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function followUpText() {
    return "What would you like to do next? I can explain the source, teach a short check, or hand this to a person.";
  }

  function addMessage(role, text, sourceKeys, options) {
    var thread = document.querySelector("#bb-thread");
    if (!thread) return;
    var opts = options || {};
    var msg = el("div", "bb-msg " + (role === "user" ? "is-user" : "is-bb"));
    var displayText = cleanReply(text);
    if (role === "bb" && opts.followUp !== false && displayText.indexOf("What would you like to do next?") === -1) {
      displayText += "\n\n" + followUpText();
    }
    msg.appendChild(el("p", null, displayText));

    var resolved = normalizeSources(sourceKeys);
    if (resolved.length) {
      var box = el("div", "bb-sources");
      box.appendChild(el("span", "bb-sources-label", "Sources and retrieval date"));
      resolved.forEach(function (source) {
        var label = source.title + " (retrieved " + prettyDate(source.retrieved) + ")";
        if (source.public === false) {
          box.appendChild(el("span", "bb-source-link is-hidden-link", label));
        } else {
          var link = el("a", "bb-source-link", label);
          link.href = source.url;
          link.target = "_blank";
          link.rel = "noreferrer";
          box.appendChild(link);
        }
      });
      msg.appendChild(box);
    }

    if (opts.handover) {
      var hand = el("button", "ghost small bb-handover", "Hand over to a person");
      hand.type = "button";
      hand.addEventListener("click", function () {
        hand.disabled = true;
        hand.textContent = "Handover requested";
        addMessage(
          "bb",
          "Handover requested. A named payroll specialist will review the process question. No pay change is made here."
        );
        pushHistory("assistant", "Handover requested.");
      });
      msg.appendChild(hand);
    }

    if (role === "bb" && opts.followUps && opts.followUps.length) {
      var actions = el("div", "bb-followups");
      opts.followUps.forEach(function (item) {
        var next = el("button", "bb-followup", item.label);
        next.type = "button";
        next.addEventListener("click", function () { answerQuestion(item.question); });
        actions.appendChild(next);
      });
      msg.appendChild(actions);
    }

    thread.appendChild(msg);
    thread.scrollTop = thread.scrollHeight;
  }

  function addTyping() {
    var thread = document.querySelector("#bb-thread");
    if (!thread) return null;
    var msg = el("div", "bb-msg is-bb is-typing");
    msg.appendChild(el("p", null, "Checking the live source library."));
    thread.appendChild(msg);
    thread.scrollTop = thread.scrollHeight;
    return msg;
  }

  function removeTyping(node) {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  async function askBackend(question) {
    var config = window.AIPCI_CONFIG || {};
    var workerUrl = String(config.workerUrl || "").trim();
    if (!workerUrl) return null;
    try {
      var response = await fetch(workerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "Chat with BB",
          prompt: "Answer the user's latest question as BB. Use the conversation history to understand follow-up questions. " +
            "Use only the approved source context, say when the context is insufficient, and never make an individual pay decision.\n\n" +
            "Approved source context: official Belastingdienst guidance, UWV guidance, Deel Global Payroll guidance, and Akai source notes. Retrieval date: " + RETRIEVAL_DATE + ".\n\n" +
            "Conversation history:\n" + HISTORY.slice(-8).map(function (item) { return item.role + ": " + item.content; }).join("\n") +
            "\n\nLatest question:\n" + question,
          history: HISTORY.slice(-8),
        }),
      });
      if (!response.ok) return null;
      var data = await response.json();
      if (!data || !data.text) return null;
      return { answer: data.text, sources: [], handover: false, live: true };
    } catch (error) {
      return null;
    }
  }

  function probeBackend() {
    var config = window.AIPCI_CONFIG || {};
    if (String(config.workerUrl || "").trim()) {
      setSourceStatus("Live Worker");
      return;
    }
    setSourceStatus("Source registry");
  }

  function localAnswer(question) {
    var lower = question.toLowerCase();
    var best = null;
    var bestScore = 0;
    KB.forEach(function (item) {
      var score = 0;
      item.keys.forEach(function (key) {
        if (lower.indexOf(key) !== -1) score += 1;
      });
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    });
    return best;
  }

  async function answerQuestion(raw) {
    var question = String(raw || "").trim();
    if (!question) return;

    for (var p = 0; p < PII_PATTERNS.length; p += 1) {
      if (PII_PATTERNS[p].test(question)) {
        addMessage("user", "[Message removed: personal identifier detected]");
        addMessage(
          "bb",
          "Stop. I cannot take names, BSNs, IBANs, emails, or phone numbers. I removed the message and did not save it. Please ask a process question without personal data."
        );
        return;
      }
    }

    addMessage("user", question);
    pushHistory("user", question);

    for (var i = 0; i < INDIVIDUAL_PATTERNS.length; i += 1) {
      if (INDIVIDUAL_PATTERNS[i].test(question)) {
        addMessage(
          "bb",
          "I cannot decide or calculate an individual pay outcome. I can explain the process, cite the official source, or hand the case to a named payroll specialist. Do not paste names, BSNs, IBANs, or payslips.",
          ["rates", "table1"],
          { handover: true }
        );
        return;
      }
    }

    var typing = addTyping();
    var live = await askBackend(question);
    removeTyping(typing);

    if (live) {
      addMessage("bb", live.answer, live.sources || [], { handover: Boolean(live.handover) });
      setSourceStatus(live.live ? "Live sources" : "Source registry");
      pushHistory("assistant", live.answer);
      return;
    }

    var best = localAnswer(question);
    if (best) {
      addMessage("bb", best.answer, best.sources, { handover: best.handover });
      pushHistory("assistant", best.answer);
      setSourceStatus("Offline fallback");
      return;
    }

    addMessage(
      "bb",
      "I do not have a sourced answer for that exact question. I can hand it to a person, or you can open the source library and we can narrow it to a process topic such as wage tax, brackets, the payroll tax return, UWV, Nmbrs, Deel, or Akai.",
      ["rates", "spec", "nmbrs", "deel_changelog"],
      { handover: true }
    );
    setSourceStatus("Offline fallback");
  }

  function showPath(type, output) {
    if (!output) return;
    output.innerHTML = "";
    output.appendChild(el("h4", null, type.label + " path"));
    var list = document.createElement("ol");
    type.path.forEach(function (step) {
      list.appendChild(el("li", null, step));
    });
    output.appendChild(list);
    output.appendChild(el("p", "muted small", "A pay-changing step always ends at a named human."));
  }

  function buildTrainingCard(type, container) {
    var card = el("article", "bb-train-card flip-card");
    card.tabIndex = 0;
    var inner = el("div", "flip-inner");
    var front = el("div", "flip-front");
    front.appendChild(el("h4", null, type.label));
    front.appendChild(el("p", null, type.blurb));
    front.appendChild(el("span", "flip-hint", "Hover or focus for the path"));

    var back = el("div", "flip-back");
    back.appendChild(el("h4", null, "Ordered path"));
    var list = document.createElement("ol");
    type.path.forEach(function (step) {
      list.appendChild(el("li", null, step));
    });
    back.appendChild(list);
    var button = el("button", "ghost small", "Show me a path");
    button.type = "button";
    back.appendChild(button);

    inner.appendChild(front);
    inner.appendChild(back);
    card.appendChild(inner);
    container.appendChild(card);

    card.addEventListener("click", function (event) {
      if (event.target.closest("button")) return;
      card.classList.toggle("is-flipped");
    });
    card.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        card.classList.toggle("is-flipped");
      }
    });
    button.dataset.trainingType = type.id;
  }

  function renderTraining() {
    var chatGrid = document.querySelector("#bb-training-grid");
    if (chatGrid) {
      TRAINING_TYPES.forEach(function (type) {
        buildTrainingCard(type, chatGrid);
      });
    }
    var pageGrid = document.querySelector("#training-types");
    if (pageGrid && !pageGrid.children.length) {
      TRAINING_TYPES.forEach(function (type) {
        buildTrainingCard(type, pageGrid);
      });
    }
    document.querySelectorAll("#bb-training-grid, #training-types").forEach(function (grid) {
      grid.addEventListener("click", function (event) {
        var button = event.target.closest("[data-training-type]");
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        var type = TRAINING_TYPES.find(function (item) { return item.id === button.dataset.trainingType; });
        showPath(type, document.querySelector(grid.id === "bb-training-grid" ? "#bb-train-output" : "#training-path"));
      });
    });
  }

  function renderQuick() {
    var quick = document.querySelector("#bb-quick");
    if (!quick) return;
    QUICK.forEach(function (item) {
      var button = el("button", "bb-quick-btn", item.label);
      button.type = "button";
      button.dataset.bbQuestion = item.question;
      quick.appendChild(button);
    });
    quick.addEventListener("click", function (event) {
      var button = event.target.closest("[data-bb-question]");
      if (!button) return;
      answerQuestion(button.dataset.bbQuestion);
    });
  }

  function wireForm() {
    var form = document.querySelector("#bb-form");
    if (!form) return;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var input = document.querySelector("#bb-input");
      if (!input) return;
      var value = input.value;
      input.value = "";
      answerQuestion(value);
    });
  }

  function wireTrainingLink() {
    var open = document.querySelector("#bb-open-training");
    if (!open) return;
    open.addEventListener("click", function () {
      var target = document.querySelector('[data-page-target="workspace"][data-tab-target="training"]');
      if (target) target.click();
    });
  }

  function init() {
    var form = document.querySelector("#bb-form");
    if (!form) return;
    renderQuick();
    renderTraining();
    wireForm();
    wireTrainingLink();
    addMessage("bb", "Hi there. What would you like to know about payroll processing in The Netherlands? You can ask about wage tax, sickness allowance, maternity leave, Akai, Deel, or say teach me.", [], {
      followUp: false,
      followUps: [
        { label: "Teach me", question: "Teach me a short payroll check." },
        { label: "Ask about wage tax", question: "How is wage tax withheld on Dutch payroll?" },
        { label: "Akai help", question: "Teach me the Akai verification step." },
      ],
    });
    probeBackend();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
