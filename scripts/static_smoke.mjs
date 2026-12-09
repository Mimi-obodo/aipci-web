import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "..");

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    store.set(key, String(value));
  },
  removeItem: (key) => {
    store.delete(key);
  },
};

const require = createRequire(import.meta.url);
require(path.join(projectRoot, "docs", "engine.js"));
const engine = globalThis.AIPCIEngine;
assert.ok(engine, "engine.js did not attach AIPCIEngine");

const rules = JSON.parse(
  fs.readFileSync(path.join(projectRoot, "docs", "rules", "nl_rules_v1.json"), "utf8")
);
await engine.init({ rulesData: rules });

const get = (route) => engine.handle(route, "GET", null);
const post = (route, body) => engine.handle(route, "POST", body);

const clean = await post("/api/cases", {
  anomaly_description:
    "Gross pay changed for one employee after a mid-month contract change. Net pay rose more than expected.",
  worker_classification: "Employee",
  jurisdiction: "Netherlands",
  changes_pay: true,
});
assert.equal(clean.status, "ready_for_review");
assert.equal(clean.gate_action.status, "pending");
assert.equal(clean.gate_action.pay_affecting, true);
assert.ok(clean.processor.determinations.length >= 1);
assert.ok(clean.audit.length >= 3);

const decision = await post("/api/gate/" + clean.gate_action.id + "/approve", {
  reviewer: "Ada Reviewer",
  rationale: "Checked the contract and the cited rule.",
});
assert.equal(decision.status, "approved");

const fresh = await get("/api/cases/" + clean.case_id);
assert.equal(fresh.gate_action.status, "approved");
assert.equal(fresh.gate_action.reviewer, "Ada Reviewer");
assert.equal(fresh.status, "approved");
assert.ok(
  fresh.audit.some((entry) => entry.agent === "Human gate"),
  "human gate entry is missing"
);

const intact = await get("/api/log/verify");
assert.equal(intact.ok, true);
assert.ok(intact.entries >= 5);

const tampered = JSON.parse(store.get(engine.STORAGE_KEY));
tampered.audit[1].disposition = "TAMPERED";
store.set(engine.STORAGE_KEY, JSON.stringify(tampered));
const broken = await get("/api/log/verify");
assert.equal(broken.ok, false);
assert.equal(broken.broken_id, 2);

engine.reset();

const escalated = await post("/api/cases", {
  anomaly_description: "Gross pay changed.",
  worker_classification: "Employee",
  jurisdiction: "",
  changes_pay: true,
});
assert.equal(escalated.status, "escalate");
assert.equal(escalated.gate_action, null);

const lowConfidence = await post("/api/cases", {
  anomaly_description:
    "A worker was reclassified to contractor. No wage tax was withheld on the latest pay run.",
  worker_classification: "Contractor",
  jurisdiction: "Netherlands",
  changes_pay: true,
});
assert.equal(lowConfidence.status, "ready_for_review");
assert.equal(lowConfidence.validator.gate_results[2].outcome, "review");

const blocked = await post("/api/cases", {
  anomaly_description:
    "An overtime allowance was added to gross pay and needs a wage tax answer.",
  worker_classification: "Employee",
  jurisdiction: "Netherlands",
  changes_pay: true,
});
assert.equal(blocked.status, "blocked_no_rule");
assert.equal(blocked.gate_action, null);

const lessons = await get("/api/training/lessons");
assert.ok(lessons.lessons.length >= 1);

const completed = await post("/api/training/lessons/L1/complete", {});
assert.equal(completed.progress.lessons_completed, 1);

const practice = await get("/api/training/next-case");
assert.equal(practice.id, "TC-1");
assert.equal(practice.checks, undefined);

const answer = await post("/api/training/answer", {
  case_id: practice.id,
  checks:
    "Check gross pay against the contract and wage tax withheld. Compare net pay and the tax credit.",
  escalate: "Any pension contribution goes to a human.",
});
assert.equal(answer.passed, true);
assert.ok(answer.rule.id);

const progress = await get("/api/training/progress");
assert.equal(progress.cases_passed, 1);

console.log("STATIC_ENGINE_OK");
