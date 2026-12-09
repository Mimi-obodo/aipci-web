/*
 * AIPCI static engine.
 *
 * This is a browser port of the FastAPI backend so the app can run on GitHub
 * Pages, which only serves static files. The three agents, the validator
 * gates, the human gate, the hash-chained audit log and the Tutor all run in
 * the browser. State is kept in localStorage, so each visitor has a private
 * demo. The deterministic offline mode is the default.
 */
(function (root) {
  "use strict";

  var GENESIS_PREV_HASH = "0000000000000000000000000000000000000000000000000000000000000000";
  var STORAGE_KEY = "aipci_state_v1";
  var CONFIDENCE_THRESHOLD = 0.7;

  var RULE_CONFIDENCE = {
    "WT-001": 0.95,
    "WT-002": 0.95,
    "WT-003": 0.65,
    "PEN-001": 0.6,
    "GDPR-001": 0.85,
    "GDPR-002": 0.8,
  };

  var ANSWERS = {
    "WT-001":
      "Wage tax is withheld from gross pay in bands. The first band uses " +
      "[bracket rate, to verify]. For this case, confirm the taxable wage first, " +
      "then apply the band rate. This prototype does not calculate a final amount.",
    "WT-002":
      "The payroll tax credit reduces the wage tax that is withheld. The credit is " +
      "[credit amount, to verify]. Confirm the worker qualifies before applying it.",
    "WT-003":
      "The worker classification can change whether wage tax is withheld and at " +
      "which rate. Confirm the classification from the contract and the facts before " +
      "any change. This is a judgement for a qualified reviewer, not an automatic answer.",
    "PEN-001":
      "Sector pension contributions are split between the employee and the employer. " +
      "The split is [employee share, to verify] and [employer share, to verify]. " +
      "Whether the scheme applies is a judgement and needs a human to confirm.",
    "GDPR-001":
      "Personal data must be minimised. The audit trail stores a hash of the payroll " +
      "data and redacted fields, not raw personal data. Keep only what the review needs.",
    "GDPR-002":
      "An automated decision with a significant effect on a person must involve a human. " +
      "A pay-affecting determination stops at the human gate before anything is released.",
  };

  var SUPPORTED_JURISDICTIONS = {
    netherlands: "Netherlands",
    nederland: "Netherlands",
    nl: "Netherlands",
    "the netherlands": "Netherlands",
    holland: "Netherlands",
    belgium: "Belgium",
    be: "Belgium",
    germany: "Germany",
    de: "Germany",
    france: "France",
    fr: "France",
    ireland: "Ireland",
    ie: "Ireland",
    italy: "Italy",
    it: "Italy",
    spain: "Spain",
    es: "Spain",
    poland: "Poland",
    pl: "Poland",
    sweden: "Sweden",
    se: "Sweden",
    "united kingdom": "United Kingdom",
    uk: "United Kingdom",
    "great britain": "United Kingdom",
    gb: "United Kingdom",
  };
  var SUPPORTED_JURISDICTION_NAMES = Array.from(new Set(Object.values(SUPPORTED_JURISDICTIONS)));
  var UNRESOLVED_CLASSIFICATIONS = new Set(["", "unclear", "unknown", "indeterminate", "missing", "not sure"]);
  var PAY_AFFECTING_CLASSIFICATIONS = new Set([
    "contractor",
    "self-employed",
    "self employed",
    "freelancer",
    "zzp",
    "director",
    "director_major_shareholder",
  ]);

  var REQUIRED_KEYS = ["topic", "question", "kind", "answer", "rule_ids", "confidence", "status"];
  var HASHED_COLUMNS = [
    "id",
    "case_id",
    "timestamp",
    "agent",
    "payload_hash",
    "rule_versions",
    "confidence",
    "threshold",
    "disposition",
    "reviewer",
    "decision",
    "rationale",
    "prev_hash",
  ];

  var LESSONS = [
    {
      id: "L1",
      title: "What wage tax really is",
      body:
        "Wage tax is withheld from gross pay in bands. The first band uses the rate " +
        "[bracket rate, to verify]. A later band has its own rate. The employer withholds " +
        "the tax and pays it to the tax authority on the worker's behalf.",
      rule_id: "WT-001",
    },
    {
      id: "L2",
      title: "Why a citation matters",
      body:
        "A determination without a citation is a guess. A citation ties the answer to a " +
        "named rule and a version date. If the citation cannot be resolved, the Validator " +
        "blocks the case instead of letting it reach the gate.",
      rule_id: "WT-001",
    },
    {
      id: "L3",
      title: "Why a human approves every pay change",
      body:
        "A decision with a significant effect on a person must involve a human. A " +
        "pay-affecting determination stops at the human gate. The gate is released only " +
        "when a named reviewer approves or rejects it, and the decision is written to the log.",
      rule_id: "GDPR-002",
    },
    {
      id: "L4",
      title: "Sector pension contributions",
      body:
        "A mandatory sector scheme splits the pension contribution between the employee " +
        "and the employer. The split is [employee share, to verify] and " +
        "[employer share, to verify]. Whether the scheme applies is a judgement, so a " +
        "human confirms it before the gate.",
      rule_id: "PEN-001",
    },
    {
      id: "L5",
      title: "Storing payroll data safely",
      body:
        "Personal data must be minimised. The audit trail stores a hash of the payroll " +
        "data and redacted fields, not raw values such as BSN or IBAN. Keep only what the " +
        "review needs, and for only as long as the rules allow.",
      rule_id: "GDPR-001",
    },
  ];

  var PRACTICE_CASES = [
    {
      id: "TC-1",
      title: "Pay increase mid-period",
      worker: "Synthetic worker A, employed in the Netherlands, full time.",
      anomaly:
        "Gross pay rose in the second half of the month after a contract change. " +
        "Net pay rose more than expected.",
      classification: "Employee",
      jurisdiction: "Netherlands",
      checks: [
        ["gross", "contract", "raise", "increase"],
        ["wage tax", "loonheffing", "withheld"],
        ["net pay", "credit", "take home", "take-home"],
      ],
      escalate: [["pension", "contribution"]],
      rule_id: "WT-001",
      explanation:
        "Check gross pay against the contract, check wage tax withholding, then compare " +
        "net pay. Flag any pension change for a human.",
    },
    {
      id: "TC-2",
      title: "Worker reclassified",
      worker: "Synthetic worker B, reclassified from employee to contractor.",
      anomaly:
        "A worker was reclassified from employee to contractor in the same period. " +
        "No wage tax was withheld after the change.",
      classification: "Contractor",
      jurisdiction: "Netherlands",
      checks: [
        ["classification", "contract", "employee", "contractor"],
        ["wage tax", "loonheffing", "withheld"],
      ],
      escalate: [["human", "review", "escalate", "specialist"]],
      rule_id: "WT-003",
      explanation:
        "Classification changes how wage tax is withheld. Check the contract and the " +
        "facts, then escalate the judgement to a specialist.",
    },
    {
      id: "TC-3",
      title: "Too much payroll data kept",
      worker: "Synthetic worker C, employed in the Netherlands.",
      anomaly:
        "The payroll log stored full BSN and IBAN values for every worker. The team " +
        "wants to keep the values for five years.",
      classification: "Employee",
      jurisdiction: "Netherlands",
      checks: [
        ["personal data", "bsn", "iban", "minimise", "minimize"],
        ["audit", "hash", "redact"],
        ["retention", "keep", "five years", "period"],
      ],
      escalate: [["gdpr", "privacy", "data protection", "dpo"]],
      rule_id: "GDPR-001",
      explanation:
        "Personal data must be minimised and kept for a limited period. Store a hash, " +
        "redact raw values, and involve data protection when in doubt.",
    },
  ];

  var memoryStore = new Map();

  function getStorage() {
    try {
      if (typeof localStorage !== "undefined" && localStorage) {
        return localStorage;
      }
    } catch (error) {
      /* fall through to memory */
    }
    return {
      getItem: function (key) {
        return memoryStore.has(key) ? memoryStore.get(key) : null;
      },
      setItem: function (key, value) {
        memoryStore.set(key, String(value));
      },
      removeItem: function (key) {
        memoryStore.delete(key);
      },
    };
  }

  function defaultState() {
    return {
      audit: [],
      next_audit_id: 1,
      cases: {},
      gates: {},
      lessons: {},
      results: [],
    };
  }

  function loadState() {
    var storage = getStorage();
    var raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    try {
      var parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
    } catch (error) {
      return defaultState();
    }
  }

  function saveState(state) {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function canonicalize(value) {
    if (value === null) return "null";
    var type = typeof value;
    if (type === "number" || type === "boolean" || type === "string") {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return "[" + value.map(canonicalize).join(",") + "]";
    }
    if (type === "object") {
      var keys = Object.keys(value).sort();
      return (
        "{" +
        keys
          .map(function (key) {
            return JSON.stringify(key) + ":" + canonicalize(value[key]);
          })
          .join(",") +
        "}"
      );
    }
    return "null";
  }

  async function sha256Hex(text) {
    var cryptoObject = root.crypto || (typeof crypto !== "undefined" ? crypto : null);
    if (!cryptoObject || !cryptoObject.subtle) {
      throw new Error("Web Crypto is not available. Open the site over https or localhost.");
    }
    var data = new TextEncoder().encode(text);
    var digest = await cryptoObject.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map(function (byte) {
        return byte.toString(16).padStart(2, "0");
      })
      .join("");
  }

  function hashPayload(value) {
    return sha256Hex(canonicalize(value));
  }

  function randomHex(bytes) {
    var array = new Uint8Array(bytes);
    var cryptoObject = root.crypto || (typeof crypto !== "undefined" ? crypto : null);
    if (cryptoObject && cryptoObject.getRandomValues) {
      cryptoObject.getRandomValues(array);
    } else {
      for (var index = 0; index < array.length; index += 1) {
        array[index] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(array)
      .map(function (byte) {
        return byte.toString(16).padStart(2, "0");
      })
      .join("");
  }

  var RULES = null;
  var RULE_INDEX = {};

  function setRules(data) {
    if (!data || !Array.isArray(data.rules)) {
      throw new Error("The rule store is malformed.");
    }
    RULES = data;
    RULE_INDEX = {};
    data.rules.forEach(function (rule) {
      RULE_INDEX[rule.id] = rule;
    });
  }

  async function init(options) {
    if (RULES) return;
    if (options && options.rulesData) {
      setRules(options.rulesData);
      return;
    }
    var response = await fetch("rules/nl_rules_v1.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Could not load the rule store (" + response.status + ").");
    }
    setRules(await response.json());
  }

  function rules() {
    if (!RULES) throw new Error("The rule store is not loaded.");
    return {
      version: RULES.version,
      version_date: RULES.version_date,
      status: RULES.status,
      jurisdictions: RULES.jurisdictions || SUPPORTED_JURISDICTION_NAMES,
      rules: RULES.rules,
    };
  }

  function canonicalJurisdiction(value) {
    return SUPPORTED_JURISDICTIONS[String(value || "").trim().toLowerCase()] || null;
  }

  function supportedJurisdictionText() {
    return SUPPORTED_JURISDICTION_NAMES.join(", ");
  }

  function matchRules(topic, question, jurisdiction, limit) {
    var max = limit || 2;
    var topicNorm = String(topic || "").trim().toLowerCase();
    var text = String(question || "").toLowerCase();
    var selected = String(jurisdiction || "").trim().toLowerCase();
    var scored = [];
    (RULES.rules || []).forEach(function (rule, order) {
      if (String(rule.topic || "").trim().toLowerCase() !== topicNorm) return;
      var ruleJurisdiction = String(rule.jurisdiction || "All").trim().toLowerCase();
      if (selected && ruleJurisdiction !== "all" && ruleJurisdiction !== selected) return;
      var keywords = (rule.keywords || []).map(function (word) {
        return String(word).toLowerCase();
      });
      var score = keywords.reduce(function (total, word) {
        return total + (word && text.indexOf(word) !== -1 ? 1 : 0);
      }, 0);
      if (score > 0) scored.push({ score: score, order: order, rule: rule });
    });
    scored.sort(function (left, right) {
      return right.score - left.score || left.order - right.order;
    });
    return scored.slice(0, max).map(function (item) {
      return item.rule;
    });
  }

  async function computeEntryHash(entry) {
    var body = {};
    HASHED_COLUMNS.forEach(function (column) {
      body[column] = entry[column];
    });
    return sha256Hex(canonicalize(body));
  }

  async function appendAudit(state, options) {
    var id = state.next_audit_id || state.audit.length + 1;
    state.next_audit_id = id + 1;
    var previous = state.audit.length
      ? state.audit[state.audit.length - 1].entry_hash
      : GENESIS_PREV_HASH;
    var ruleVersions = options.rule_versions;
    if (typeof ruleVersions !== "string") {
      ruleVersions = canonicalize(ruleVersions || []);
    }
    var entry = {
      id: id,
      case_id: options.case_id,
      timestamp: new Date().toISOString(),
      agent: options.agent,
      payload_hash: options.payload_hash,
      rule_versions: ruleVersions,
      confidence:
        options.confidence === undefined || options.confidence === null
          ? null
          : Number(options.confidence),
      threshold:
        options.threshold === undefined || options.threshold === null
          ? null
          : Number(options.threshold),
      disposition: options.disposition || "RECORDED",
      reviewer: options.reviewer === undefined ? null : options.reviewer,
      decision: options.decision === undefined ? null : options.decision,
      rationale: options.rationale === undefined ? null : options.rationale,
      prev_hash: previous,
    };
    entry.entry_hash = await computeEntryHash(entry);
    state.audit.push(entry);
    return entry.id;
  }

  async function verifyChain(state) {
    var previous = GENESIS_PREV_HASH;
    for (var index = 0; index < state.audit.length; index += 1) {
      var entry = state.audit[index];
      if (entry.prev_hash !== previous) {
        return {
          ok: false,
          entries: state.audit.length,
          broken_id: entry.id,
          reason: "prev_hash does not match the previous entry",
        };
      }
      var expected = await computeEntryHash(entry);
      if (entry.entry_hash !== expected) {
        return {
          ok: false,
          entries: state.audit.length,
          broken_id: entry.id,
          reason: "entry_hash does not match the stored content",
        };
      }
      previous = entry.entry_hash;
    }
    return {
      ok: true,
      entries: state.audit.length,
      broken_id: null,
      reason: "hash chain is intact",
    };
  }

  function workerUrl() {
    var config = root.AIPCI_CONFIG || {};
    return String(config.workerUrl || "").trim();
  }

  async function workerGenerate(role, prompt) {
    var url = workerUrl();
    if (!url) return null;
    try {
      var response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: role, prompt: prompt }),
      });
      if (!response.ok) return null;
      var data = await response.json();
      if (typeof data.text === "string" && data.text.trim()) return data.text.trim();
      return null;
    } catch (error) {
      return null;
    }
  }

  function extractJson(text) {
    var fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    var candidate = fenced ? fenced[1] : text;
    var start = candidate.indexOf("{");
    var end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch (error) {
      return null;
    }
  }

  async function askAnalyserModel(anomaly, classification, jurisdiction) {
    var prompt =
      "Split this payroll anomaly into separate questions. Return JSON only, " +
      'as {"questions": [{"topic": "wage tax|pension|GDPR", "question": "...", ' +
      '"kind": "deterministic|interpretive"}]}. Use at most three questions. ' +
      "Mark arithmetic as deterministic and judgement as interpretive.\n\n" +
      "Jurisdiction: " + jurisdiction + "\nAnomaly: " + anomaly +
      "\nWorker classification: " + classification;
    var text = await workerGenerate("Issue Analyser", prompt);
    if (!text) return null;
    var data = extractJson(text);
    if (!data || !Array.isArray(data.questions)) return null;
    var cleaned = [];
    data.questions.slice(0, 3).forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var topic = String(item.topic || "").trim();
      var question = String(item.question || "").trim();
      var kind = String(item.kind || "").trim().toLowerCase();
      if (!question || ["wage tax", "pension", "gdpr"].indexOf(topic.toLowerCase()) === -1) {
        return;
      }
      if (kind !== "deterministic" && kind !== "interpretive") kind = "interpretive";
      cleaned.push({ topic: topic, question: question, kind: kind });
    });
    return cleaned.length ? cleaned : null;
  }

  async function askProcessorModel(question, rule) {
    var prompt =
      "Draft one short determination for this payroll question. Use only the rule " +
      "below, keep every placeholder such as [to verify] intact, and do not give a " +
      "final tax figure. Do not use em dashes.\n\n" +
      "Question: " + question + "\n" +
      "Rule id: " + rule.id + "\nRule text: " + (rule.text || "") + "\n" +
      "Rule source: " + (rule.source || "");
    return workerGenerate("Processor", prompt);
  }

  function escalate(reason) {
    return {
      agent: "Issue Analyser",
      status: "escalate",
      status_label: "Escalated: missing jurisdiction or classification",
      reason: reason,
      questions: [],
      source: "rules",
    };
  }

  function mockQuestions(anomaly, classification) {
    var text = anomaly.toLowerCase();
    var questions = [
      {
        topic: "wage tax",
        question: "How is wage tax withheld on the gross pay in this case?",
        kind: "deterministic",
      },
    ];

    if (["net", "credit", "take-home", "take home"].some(function (word) {
      return text.indexOf(word) !== -1;
    })) {
      questions.push({
        topic: "wage tax",
        question: "How does the payroll tax credit change the amount withheld on net pay?",
        kind: "deterministic",
      });
    }

    if (["pension", "contribution", "scheme", "pensioen"].some(function (word) {
      return text.indexOf(word) !== -1;
    })) {
      questions.push({
        topic: "pension",
        question:
          "Should a sector pension contribution apply, and how is it split " +
          "between the employee and the employer?",
        kind: "interpretive",
      });
    }

    if (["data", "gdpr", "privacy", "bsn", "iban", "record", "audit"].some(function (word) {
      return text.indexOf(word) !== -1;
    })) {
      questions.push({
        topic: "GDPR",
        question:
          "How should personal data be stored, and what may be kept in the audit trail?",
        kind: "interpretive",
      });
    }

    if (
      [
        "contractor",
        "self-employed",
        "self employed",
        "freelancer",
        "zzp",
        "director",
        "director_major_shareholder",
      ].indexOf(classification.toLowerCase()) !== -1
    ) {
      questions.push({
        topic: "wage tax",
        question:
          "Does the worker classification change how this worker should be " +
          "treated for payroll?",
        kind: "interpretive",
      });
    }

    if (["overtime", "bonus", "allowance", "expense", "travel"].some(function (word) {
      return text.indexOf(word) !== -1;
    })) {
      questions.push({
        topic: "allowances",
        question: "How should this allowance be treated for wage tax and payroll?",
        kind: "interpretive",
      });
    }

    return questions;
  }

  async function analyse(anomaly, classification, jurisdiction) {
    var anomalyText = String(anomaly || "").trim();
    var jurisdictionText = String(jurisdiction || "").trim();
    var classificationText = String(classification || "").trim();

    if (!jurisdictionText) {
      return escalate(
        "Missing jurisdiction. The country decides which wage tax and pension " +
          "rules apply, so this case cannot continue."
      );
    }
    if (!canonicalJurisdiction(jurisdictionText)) {
      return escalate(
        "Jurisdiction '" + jurisdictionText + "' is not in the 10-country rule set. " +
          "Supported jurisdictions: " + supportedJurisdictionText() + "."
      );
    }
    if (UNRESOLVED_CLASSIFICATIONS.has(classificationText.toLowerCase())) {
      return escalate(
        "Worker classification is unclear. The classification changes how wage " +
          "tax is withheld, so a human must resolve it first."
      );
    }
    if (!anomalyText) {
      return escalate("The anomaly description is empty. Describe what changed in the pay run.");
    }

    var generated = await askAnalyserModel(anomalyText, classificationText, jurisdictionText);
    if (generated) {
      return {
        agent: "Issue Analyser",
        status: "ok",
        status_label: "Questions ready",
        reason: null,
        questions: generated,
        source: "anthropic proxy",
      };
    }

    return {
      agent: "Issue Analyser",
      status: "ok",
      status_label: "Questions ready",
      reason: null,
      questions: mockQuestions(anomalyText, classificationText),
      source: "offline mock",
    };
  }

  function noRuleDetermination(topic, question, kind) {
    return {
      topic: topic,
      question: question,
      kind: kind || "interpretive",
      answer:
        "No rule found for this question. The case is blocked and a human must review it " +
        "before anything changes.",
      rule_ids: [],
      confidence: 0.0,
      status: "no rule found",
    };
  }

  async function processQuestions(questions, jurisdiction) {
    var determinations = [];
    var usedModel = false;

    for (var index = 0; index < questions.length; index += 1) {
      var question = questions[index];
      var topic = String(question.topic || "").trim();
      var promptText = String(question.question || "").trim();
      var requestedKind = String(question.kind || "interpretive").trim().toLowerCase();
      var matches = matchRules(topic, promptText, jurisdiction);

      if (!matches.length) {
        determinations.push(noRuleDetermination(topic, promptText, requestedKind));
        continue;
      }

      var primary = matches[0];
      var ruleIds = matches.map(function (rule) {
        return rule.id;
      });
      var allDeterministic = matches.every(function (rule) {
        return Boolean(rule.deterministic);
      });
      var kind =
        requestedKind === "deterministic" && allDeterministic
          ? "deterministic"
          : "interpretive";
      var confidence =
        primary.confidence !== undefined
          ? Number(primary.confidence)
          : RULE_CONFIDENCE[primary.id] === undefined
          ? 0.75
          : RULE_CONFIDENCE[primary.id];
      var answer = primary.answer || ANSWERS[primary.id] || primary.text || "";

      if (kind === "interpretive") {
        var drafted = await askProcessorModel(promptText, primary);
        if (drafted) {
          answer = drafted;
          usedModel = true;
        }
      }

      determinations.push({
        topic: topic,
        question: promptText,
        kind: kind,
        answer: answer,
        rule_ids: ruleIds,
        confidence: confidence,
        status: "ok",
      });
    }

    return {
      agent: "Processor",
      determinations: determinations,
      source: usedModel ? "anthropic proxy" : "offline mock",
    };
  }

  function schemaOk(determinations) {
    if (!Array.isArray(determinations) || !determinations.length) return false;
    return determinations.every(function (determination) {
      if (!determination || typeof determination !== "object") return false;
      if (
        !REQUIRED_KEYS.every(function (key) {
          return key in determination;
        })
      ) {
        return false;
      }
      if (!Array.isArray(determination.rule_ids)) return false;
      return typeof determination.confidence === "number";
    });
  }

  function validate(determinations, changesPay, classification) {
    var schemaPass = schemaOk(determinations);
    var gateResults = [
      {
        gate: "Gate 1: Schema",
        outcome: schemaPass ? "pass" : "fail",
        detail: schemaPass
          ? "Every determination has the required fields."
          : "A determination is missing required fields or is not a list.",
      },
    ];

    var unknownIds = [];
    var noRuleQuestions = [];
    var confidences = [];

    (Array.isArray(determinations) ? determinations : []).forEach(function (determination) {
      if (!determination || typeof determination !== "object") return;
      if (determination.status === "no rule found") {
        noRuleQuestions.push(String(determination.question || ""));
        return;
      }
      (determination.rule_ids || []).forEach(function (ruleId) {
        if (!RULE_INDEX[ruleId]) unknownIds.push(String(ruleId));
      });
      if (typeof determination.confidence === "number") {
        confidences.push(determination.confidence);
      }
    });

    var citationsOk = !unknownIds.length && !noRuleQuestions.length;
    var citationDetail;
    if (unknownIds.length) {
      citationDetail = "Unknown rule ids: " + Array.from(new Set(unknownIds)).sort().join(", ");
    } else if (noRuleQuestions.length) {
      citationDetail = "No matching rule for: " + noRuleQuestions.join("; ");
    } else {
      citationDetail = "Every cited rule resolves to the rule store.";
    }
    gateResults.push({
      gate: "Gate 2: Citations",
      outcome: citationsOk ? "pass" : "fail",
      detail: citationDetail,
    });

    var minConfidence = confidences.length ? Math.min.apply(null, confidences) : 0.0;
    var confidenceOk = minConfidence >= CONFIDENCE_THRESHOLD;
    gateResults.push({
      gate: "Gate 3: Confidence",
      outcome: confidenceOk ? "pass" : "review",
      detail:
        "Lowest confidence " +
        minConfidence.toFixed(2) +
        " against threshold " +
        CONFIDENCE_THRESHOLD.toFixed(2) +
        ". " +
        (confidenceOk
          ? "High enough to proceed to the gate."
          : "Too low to proceed without a human."),
    });

    var payAffecting =
      Boolean(changesPay) ||
      PAY_AFFECTING_CLASSIFICATIONS.has(String(classification || "").trim().toLowerCase());
    gateResults.push({
      gate: "Gate 4: Human gate",
      outcome: payAffecting ? "pending_human" : "not_required",
      detail: payAffecting
        ? "This case changes pay or classification, so a human must approve."
        : "This case does not change pay, so no pay gate is required.",
    });

    var status;
    var disposition;
    var label;
    if (!schemaPass) {
      status = "blocked_schema";
      disposition = "REFUSED";
      label = "Blocked: malformed determination";
    } else if (unknownIds.length) {
      status = "blocked_citation";
      disposition = "REFUSED";
      label = "Blocked: unknown rule citation";
    } else if (noRuleQuestions.length) {
      status = "blocked_no_rule";
      disposition = "REFUSED";
      label = "Blocked: no rule found";
    } else if (payAffecting || !confidenceOk) {
      status = "ready_for_review";
      disposition = "AWAITING_HUMAN_REVIEW";
      label = "Ready for human review";
    } else {
      status = "ready_no_gate";
      disposition = "READY";
      label = "Ready, no pay change";
    }

    return {
      agent: "Validator",
      threshold: CONFIDENCE_THRESHOLD,
      confidence: Math.round(minConfidence * 10000) / 10000,
      pay_affecting: payAffecting,
      status: status,
      status_label: label,
      disposition: disposition,
      gate_results: gateResults,
    };
  }

  function createGate(state, caseId, payAffecting, payloadHashValue) {
    var id = "gate_" + randomHex(6);
    var action = {
      id: id,
      case_id: caseId,
      status: "pending",
      pay_affecting: Boolean(payAffecting),
      payload_hash: payloadHashValue,
      created_at: new Date().toISOString(),
      reviewer: null,
      rationale: null,
      decided_at: null,
    };
    state.gates[id] = action;
    return action;
  }

  function latestGateForCase(state, caseId) {
    var found = null;
    Object.values(state.gates || {}).forEach(function (action) {
      if (action.case_id === caseId) found = action;
    });
    return found;
  }

  async function decideGate(actionId, status, body) {
    var state = loadState();
    var action = state.gates[actionId];
    if (!action) throw new Error("gate action not found");
    if (action.status !== "pending") {
      throw new Error("gate action " + actionId + " is already " + action.status);
    }

    var reviewer = String((body && body.reviewer) || "").trim() || "Unnamed reviewer";
    var rationale = String((body && body.rationale) || "").trim();

    action.status = status;
    action.reviewer = reviewer;
    action.rationale = rationale;
    action.decided_at = new Date().toISOString();

    await appendAudit(state, {
      case_id: action.case_id,
      agent: "Human gate",
      payload_hash: action.payload_hash || "",
      rule_versions: [],
      disposition: status === "approved" ? "APPROVED" : "REJECTED",
      reviewer: reviewer,
      decision: status,
      rationale: rationale,
    });

    var trail = state.cases[action.case_id];
    if (trail) {
      trail.gate_action = JSON.parse(JSON.stringify(action));
      trail.status = status;
      trail.status_label = status === "approved" ? "Approved by human" : "Rejected by human";
      state.cases[action.case_id] = trail;
    }

    saveState(state);
    return {
      gate_action: JSON.parse(JSON.stringify(action)),
      case_id: action.case_id,
      status: status,
    };
  }

  function decorate(state, trail) {
    var data = JSON.parse(JSON.stringify(trail));
    data.audit = state.audit.filter(function (entry) {
      return entry.case_id === data.case_id;
    });
    var action = latestGateForCase(state, data.case_id);
    if (action) data.gate_action = JSON.parse(JSON.stringify(action));
    return data;
  }

  async function createCase(input) {
    if (!RULES) throw new Error("The rule store is not loaded.");
    var state = loadState();

    var caseId = "case_" + randomHex(5);
    var createdAt = new Date().toISOString();
    var requestedJurisdiction =
      input && input.jurisdiction !== undefined ? String(input.jurisdiction) : "Netherlands";
    var caseInput = {
      anomaly_description: String(
        input && input.anomaly_description !== undefined ? input.anomaly_description : ""
      ),
      worker_classification:
        input && input.worker_classification !== undefined
          ? String(input.worker_classification)
          : "Employee",
      jurisdiction: canonicalJurisdiction(requestedJurisdiction) || requestedJurisdiction,
      changes_pay: !(input && input.changes_pay === false),
    };

    var analyserOut = await analyse(
      caseInput.anomaly_description,
      caseInput.worker_classification,
      caseInput.jurisdiction
    );

    await appendAudit(state, {
      case_id: caseId,
      agent: "Issue Analyser",
      payload_hash: await hashPayload(analyserOut),
      rule_versions: RULES.version,
      disposition: analyserOut.status === "escalate" ? "ESCALATED" : "QUESTIONS_READY",
    });

    var trail = {
      case_id: caseId,
      created_at: createdAt,
      input: caseInput,
      analyser: analyserOut,
      processor: null,
      validator: null,
      gate_action: null,
      status: analyserOut.status,
      status_label: analyserOut.status_label,
    };

    if (analyserOut.status === "escalate") {
      state.cases[caseId] = trail;
      saveState(state);
      return decorate(state, trail);
    }

    var processorOut = await processQuestions(analyserOut.questions, caseInput.jurisdiction);
    for (var index = 0; index < processorOut.determinations.length; index += 1) {
      var determination = processorOut.determinations[index];
      await appendAudit(state, {
        case_id: caseId,
        agent: "Processor",
        payload_hash: await hashPayload(determination),
        rule_versions: RULES.version,
        confidence: determination.confidence,
        disposition:
          determination.status === "no rule found" ? "NO_RULE_FOUND" : "DETERMINATION",
      });
    }

    var validatorOut = validate(
      processorOut.determinations,
      caseInput.changes_pay,
      caseInput.worker_classification
    );

    await appendAudit(state, {
      case_id: caseId,
      agent: "Validator",
      payload_hash: await hashPayload(validatorOut),
      rule_versions: RULES.version,
      confidence: validatorOut.confidence,
      threshold: CONFIDENCE_THRESHOLD,
      disposition: validatorOut.disposition,
    });

    if (validatorOut.disposition === "AWAITING_HUMAN_REVIEW") {
      trail.gate_action = createGate(
        state,
        caseId,
        validatorOut.pay_affecting,
        await hashPayload({
          case_id: caseId,
          disposition: validatorOut.disposition,
          confidence: validatorOut.confidence,
        })
      );
    }

    trail.processor = processorOut;
    trail.validator = validatorOut;
    trail.status = validatorOut.status;
    trail.status_label = validatorOut.status_label;
    state.cases[caseId] = trail;
    saveState(state);
    return decorate(state, trail);
  }

  function getCase(caseId) {
    var state = loadState();
    var trail = state.cases[caseId];
    if (!trail) throw new Error("case not found");
    return decorate(state, trail);
  }

  function listLogEntries(caseId) {
    var state = loadState();
    var entries = caseId
      ? state.audit.filter(function (entry) {
          return entry.case_id === caseId;
        })
      : state.audit;
    return { entries: JSON.parse(JSON.stringify(entries)), count: entries.length };
  }

  async function verifyLog() {
    return verifyChain(loadState());
  }

  function lessons() {
    var state = loadState();
    return {
      lessons: LESSONS.map(function (lesson) {
        return Object.assign({}, lesson, {
          completed: Boolean(state.lessons[lesson.id]),
        });
      }),
      completed: Object.keys(state.lessons || {}),
    };
  }

  function completeLesson(lessonId) {
    var exists = LESSONS.some(function (lesson) {
      return lesson.id === lessonId;
    });
    if (!exists) throw new Error("lesson not found");
    var state = loadState();
    state.lessons[lessonId] = new Date().toISOString();
    saveState(state);
    return progress();
  }

  function caseAttemptCounts(state) {
    var counts = {};
    (state.results || []).forEach(function (result) {
      counts[result.case_id] = (counts[result.case_id] || 0) + 1;
    });
    return counts;
  }

  function nextCase() {
    var state = loadState();
    var counts = caseAttemptCounts(state);
    var ordered = PRACTICE_CASES.slice().sort(function (left, right) {
      var leftCount = counts[left.id] || 0;
      var rightCount = counts[right.id] || 0;
      return leftCount - rightCount || PRACTICE_CASES.indexOf(left) - PRACTICE_CASES.indexOf(right);
    });
    var chosen = ordered[0];
    return {
      id: chosen.id,
      title: chosen.title,
      worker: chosen.worker,
      anomaly: chosen.anomaly,
      classification: chosen.classification,
      jurisdiction: chosen.jurisdiction,
      attempts: counts[chosen.id] || 0,
    };
  }

  function findPractice(caseId) {
    for (var index = 0; index < PRACTICE_CASES.length; index += 1) {
      if (PRACTICE_CASES[index].id === caseId) return PRACTICE_CASES[index];
    }
    return null;
  }

  function answerPractice(caseId, checks, escalateText) {
    var state = loadState();
    var found = findPractice(caseId);
    if (!found) throw new Error("practice case not found");

    var checksText = String(checks || "").toLowerCase();
    var escalateLower = String(escalateText || "").toLowerCase();

    var right = [];
    var missing = [];
    found.checks.forEach(function (group) {
      var matched = group.some(function (keyword) {
        return checksText.indexOf(keyword) !== -1;
      });
      if (matched) right.push(group[0]);
      else missing.push(group[0]);
    });

    var escalateRight = [];
    var escalateMissing = [];
    found.escalate.forEach(function (group) {
      var matched = group.some(function (keyword) {
        return escalateLower.indexOf(keyword) !== -1;
      });
      if (matched) escalateRight.push(group[0]);
      else escalateMissing.push(group[0]);
    });

    var passed = !missing.length && !escalateMissing.length;
    var feedback;
    if (passed) {
      feedback = "Passed. You checked: " + right.join(", ") + ".";
      if (escalateRight.length) {
        feedback += " You escalated: " + escalateRight.join(", ") + ".";
      }
    } else {
      var parts = ["Not yet."];
      if (missing.length) parts.push("You still need to check: " + missing.join(", ") + ".");
      if (escalateMissing.length) {
        parts.push("You still need to escalate: " + escalateMissing.join(", ") + ".");
      }
      feedback = parts.join(" ");
    }

    state.results.push({
      case_id: caseId,
      passed: passed,
      feedback: feedback,
      checks_answer: checks || "",
      escalate_answer: escalateText || "",
      created_at: new Date().toISOString(),
    });
    saveState(state);

    var rule = RULE_INDEX[found.rule_id] || {};
    return {
      case_id: caseId,
      passed: passed,
      right: right,
      missing: missing,
      escalate_right: escalateRight,
      escalate_missing: escalateMissing,
      feedback: feedback,
      explanation: found.explanation,
      rule: {
        id: rule.id || found.rule_id,
        text: rule.text || "",
        source: rule.source || "",
      },
      progress: progress(),
    };
  }

  function progress() {
    var state = loadState();
    var lessonsCompleted = Object.keys(state.lessons || {}).length;
    var lessonsTotal = LESSONS.length;
    var results = state.results || [];
    var casesPassed = results.filter(function (result) {
      return result.passed;
    }).length;
    var casesTotal = PRACTICE_CASES.length;
    var denominator = lessonsTotal + casesTotal;
    var numerator = lessonsCompleted + Math.min(casesPassed, casesTotal);
    var percent = denominator ? Math.round((100 * numerator) / denominator) : 0;
    return {
      lessons_completed: lessonsCompleted,
      lessons_total: lessonsTotal,
      cases_attempted: results.length,
      cases_passed: casesPassed,
      cases_total: casesTotal,
      percent: percent,
    };
  }

  function health() {
    return {
      status: "ok",
      offline: !workerUrl(),
      model: workerUrl() ? "anthropic proxy" : "browser mock",
      confidence_threshold: CONFIDENCE_THRESHOLD,
      rule_version: RULES ? RULES.version : "unknown",
      rule_status: RULES ? RULES.status : "unknown",
      storage: "localStorage",
    };
  }

  async function handle(path, method, body) {
    var verb = (method || "GET").toUpperCase();

    if (path === "/api/health" && verb === "GET") return health();
    if (path === "/api/rules" && verb === "GET") return rules();

    if (path === "/api/cases" && verb === "POST") return createCase(body || {});

    var match = path.match(/^\/api\/cases\/([^/]+)$/);
    if (match && verb === "GET") return getCase(match[1]);

    match = path.match(/^\/api\/gate\/([^/]+)\/(approve|reject)$/);
    if (match && verb === "POST") {
      return decideGate(
        match[1],
        match[2] === "approve" ? "approved" : "rejected",
        body || {}
      );
    }

    if (path === "/api/log/verify" && verb === "GET") return verifyLog();

    if (path.indexOf("/api/log/entries") === 0 && verb === "GET") {
      var query = path.split("?")[1] || "";
      var params = new URLSearchParams(query);
      return listLogEntries(params.get("case_id"));
    }

    if (path === "/api/training/lessons" && verb === "GET") return lessons();

    match = path.match(/^\/api\/training\/lessons\/([^/]+)\/complete$/);
    if (match && verb === "POST") {
      return { completed: match[1], progress: completeLesson(match[1]) };
    }

    if (path === "/api/training/next-case" && verb === "GET") return nextCase();

    if (path === "/api/training/answer" && verb === "POST") {
      return answerPractice(
        (body && body.case_id) || "",
        (body && body.checks) || "",
        (body && body.escalate) || ""
      );
    }

    if (path === "/api/training/progress" && verb === "GET") return progress();

    throw new Error("Unknown route: " + path);
  }

  function reset() {
    getStorage().removeItem(STORAGE_KEY);
  }

  root.AIPCIEngine = {
    init: init,
    reset: reset,
    handle: handle,
    health: health,
    rules: rules,
    getCase: getCase,
    verifyLog: verifyLog,
    STORAGE_KEY: STORAGE_KEY,
    _debug: {
      loadState: loadState,
      saveState: saveState,
      verifyChain: verifyChain,
      canonicalize: canonicalize,
      sha256Hex: sha256Hex,
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
