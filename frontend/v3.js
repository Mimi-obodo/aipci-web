(function () {
  "use strict";

  var TYPES = [
    ["Live training sessions", "FaChalkboardTeacher", "Practical, well-attended sessions with examples.", "Use when a team needs a shared starting point."],
    ["Peer demos and sharing calls", "FaUsers", "Staff show one another how they work.", "Use when local examples will unblock adoption."],
    ["Open prompt channel", "FaComments", "A shared place to post and reuse safe prompts.", "Use when questions recur across the team."],
    ["Formal learning paths", "FaGraduationCap", "Structured courses with a clear sequence.", "Use when the skill needs consistent coverage."],
    ["Practical example presentations", "FaLightbulb", "Short walkthroughs of real synthetic cases.", "Use when the team learns best by seeing the work."],
    ["Chat with BB", "FaRobot", "A guided assistant that teaches and quizzes on demand.", "Use when support is needed between sessions."],
  ];
  var TRAINING_OUTPUTS = [
    ["Live training sessions", "A facilitated payroll lab", "You will practise a salary variance, compare it with the approved record, and explain the handoff to a reviewer.", "Start with a synthetic case, name the evidence, then explain which question needs a human.", "Belastingdienst payroll guidance"],
    ["Peer demos and sharing calls", "A colleague-led working session", "You will watch a safe workflow, ask why each check exists, and repeat the control using your own synthetic example.", "Show the team how you would detect an unexplained salary difference without guessing.", "AIPCI handoff and audit pattern"],
    ["Open prompt channel", "A reusable prompt practice", "You will turn a vague payroll question into a bounded prompt with a source requirement and a human stop condition.", "Write a prompt that asks for questions and evidence, not a final pay decision.", "AIPCI prompt safety rules"],
    ["Formal learning paths", "A structured capability sequence", "You will move from foundations to controls, privacy, AI integration, and a final assessment.", "Choose the next course based on role, time, and the skill gap you need to close.", "AIPCI Academy pathway"],
    ["Practical example presentations", "A case walkthrough studio", "You will read a complete synthetic case, identify the source, and explain the reason for escalation.", "Present the case from anomaly to rule to named reviewer in five clear steps.", "Official source registry"],
    ["Chat with BB", "An always-available guided coach", "You will ask BB to teach, quiz, explain a source, and hand over a personal or urgent decision.", "Ask BB one process question, then challenge the answer with a follow-up question.", "BB approved source context"],
  ];
  var AKAI_STEPS = [
    ["Why Akai, and what changed", "Read the synthetic update summary and explain it in your own words.", "Understanding"],
    ["Safe access", "Use the approved route. Never paste names, identifiers, credentials, or payslips into an agent.", "Safety"],
    ["Start a case", "Create a synthetic anomaly with classification, jurisdiction, and pay impact.", "Accuracy"],
    ["Watch the pipeline", "Follow Intake, Processor, and Validator and note each handoff.", "Understanding"],
    ["Read the output", "Find two rules, their sources, and their retrieval dates.", "Verification"],
    ["Verify", "Complete the verification checklist and name one item that still needs checking.", "Verification"],
    ["Escalate", "Handle missing jurisdiction without guessing. Stop and hand it to a person.", "Judgement"],
    ["Decide at the gate", "Approve a correct synthetic case or reject a flawed one with a sourced reason.", "Judgement"],
    ["Record and hand over", "Write a short, pseudonymous handover note another colleague can use.", "Communication"],
    ["Final assessment", "Complete three synthetic scenarios and review the five-criteria score.", "Full rubric"],
  ];
  var RUBRIC = [
    [1, "Underperforming", "Not attempted, wrong, or unsafe"], [2, "Underperforming", "Major errors or a safety rule broken"],
    [3, "Underperforming", "Partly correct, key steps missing"], [4, "Developing", "Some steps correct, one major gap"],
    [5, "Developing", "Mostly correct, verification incomplete"], [6, "Competent", "Correct and complete with minor gaps"],
    [7, "Competent", "Correct, sourced, and clearly communicated"], [8, "Proficient", "Correct, fast, careful, catches an extra issue"],
    [9, "Advanced", "Expert accuracy and process improvement"], [10, "Expert", "Flawless and able to teach the module"],
  ];
  var KPIS = [
    ["K1", "Completion on time", "Completed on time / assigned", "Training progress", "1 under 40%; 5 at 70%; 10 at 100% and early"],
    ["K2", "Assessment quality", "Mean of five rubric criteria", "Scores file", "The average score itself"],
    ["K3", "Active use", "Weeks with a synthetic case / weeks", "Case artifacts", "1 none; 5 at 50%; 10 every week"],
    ["K4", "Verification rate", "Checklists completed / cases gated", "Case artifacts", "1 under 20%; 5 at 70%; 10 at 100%"],
    ["K5", "Confidence gain", "Post confidence minus pre confidence", "Start and end survey", "Mapped to 1 to 10, capped"],
  ];

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }
  function addView(name, html) {
    if (document.querySelector('[data-page-view="' + name + '"]')) return;
    var node = document.createElement("div");
    node.className = "page-view v3-page";
    node.dataset.pageView = name;
    node.hidden = true;
    node.innerHTML = html;
    document.querySelector("main").appendChild(node);
  }
  function frame(kicker, title, lead, content) {
    return '<section class="section v3-section" aria-labelledby="v3-' + kicker.toLowerCase().replace(/\W+/g, "-") + '">' +
      '<div class="container"><p class="kicker">' + esc(kicker) + '</p><h2 class="section-title" id="v3-' + kicker.toLowerCase().replace(/\W+/g, "-") + '">' + title + '</h2><p class="section-lede">' + esc(lead) + '</p>' + content + '<div class="v3-back"><button type="button" class="ghost" data-page-target="home">Back to AIPCI</button></div></div></section>';
  }
  function trainingPage() {
    var cards = TYPES.map(function (item, index) {
      return '<article class="v3-training-card flip-card" tabindex="0"><div class="flip-inner"><div class="flip-front"><span class="v3-icon" aria-hidden="true">' + esc(item[1]) + '</span><h3>' + esc(item[0]) + '</h3><p>' + esc(item[2]) + '</p><p class="flip-hint">Flip for details</p></div><div class="flip-back"><h3>' + esc(item[0]) + '</h3><p><strong>When to use it:</strong> ' + esc(item[3]) + '</p><p><strong>Research note:</strong> The training pattern is documented in the thesis research. Chat with BB is the new project type.</p><button type="button" class="primary v3-start" data-training-choice="' + index + '">Start</button></div></div></article>';
    }).join("");
    return frame("Training ground", "Six ways to build a safe habit.", "Choose a starting type. Your choice is saved only as synthetic progress in this browser.", '<div class="v3-choice card"><h3>Show me a path</h3><div class="v3-choice-grid"><label>Role<select id="v3-role"><option>Payroll analyst</option><option>Manager</option><option>New starter</option></select></label><label>Time this week<select id="v3-time"><option>15 minutes</option><option>30 minutes</option><option>90 minutes</option></select></label><label>Preferred style<select id="v3-style"><option>doing</option><option>reading</option><option>talking</option></select></label></div><button type="button" class="primary" id="v3-path">Recommend an order</button><div id="v3-path-output" class="v3-output" aria-live="polite"></div></div><div class="v3-card-grid">' + cards + '</div><div id="v3-training-result" class="v3-training-result card" aria-live="polite"><p class="muted">Choose a training type to load its course outline, practical task, and handoff.</p></div><div class="v3-links"><button type="button" class="ghost" data-page-target="akai">Open guided Akai module</button><button type="button" class="ghost" data-page-target="rubric">View rubric and KPIs</button></div>');
  }
  function akaiPage() {
    var steps = AKAI_STEPS.map(function (step, index) {
      return '<article class="v3-step card" data-akai-step="' + index + '"><div class="v3-step-number">' + (index + 1) + '</div><div><h3>' + esc(step[0]) + '</h3><p>' + esc(step[1]) + '</p><span class="badge">' + esc(step[2]) + '</span><label class="v3-response">Your note<input type="text" data-akai-note placeholder="Write what you would check"></label><button type="button" class="primary v3-check-step">Check step</button><p class="v3-feedback" aria-live="polite"></p></div></article>';
    }).join("");
    return frame("Akai module", "A guided path with no skipped checks.", "Akai details are synthetic and must be confirmed against the approved Deel wiki before publication. No credentials or live payroll data are used.", '<div class="v3-progress"><div id="v3-akai-progress" class="progress-fill" style="width:0%"></div></div><p id="v3-akai-status" class="muted">0 of 10 checks complete.</p><div class="v3-step-list">' + steps + '</div><div class="v3-links"><button type="button" class="ghost" data-page-target="training">Back to training</button><button type="button" class="ghost" data-page-target="adoption">Open adoption dashboard</button></div>');
  }
  function rubricPage() {
    var rows = RUBRIC.map(function (row) { return '<tr><td>' + row[0] + '</td><td>' + esc(row[1]) + '</td><td>' + esc(row[2]) + '</td></tr>'; }).join("");
    var kpis = KPIS.map(function (row) { return '<article class="card"><span class="badge">' + row[0] + '</span><h3>' + esc(row[1]) + '</h3><p><strong>Formula:</strong> ' + esc(row[2]) + '</p><p><strong>Data:</strong> ' + esc(row[3]) + '</p><p class="muted">' + esc(row[4]) + '</p></article>'; }).join("");
    return frame("Rubric and KPIs", "Score the habit, not just the answer.", "Every task is scored from 1 to 10 across Understanding, Accuracy, Verification, Judgement, and Communication. A safety breach caps the overall score at 3.", '<div class="table-wrap"><table><caption>Akai assessment rubric</caption><thead><tr><th>Score</th><th>Band</th><th>Meaning</th></tr></thead><tbody>' + rows + '</tbody></table></div><div class="v3-card-grid v3-kpi-grid">' + kpis + '</div><p class="v3-callout">A trainee needs an overall score of 6 or more to be marked trained. Overall adoption is the mean of K1 to K5, rounded to one decimal.</p>');
  }
  function adoptionPage() {
    var values = [8, 7, 6, 8, 5];
    var points = values.map(function (value, index) { var angle = -Math.PI / 2 + index * (Math.PI * 2 / 5); var radius = value * 11; return (150 + Math.cos(angle) * radius).toFixed(1) + "," + (150 + Math.sin(angle) * radius).toFixed(1); }).join(" ");
    var rows = KPIS.map(function (row, index) { return '<tr><td>' + row[0] + '</td><td>' + esc(row[1]) + '</td><td>' + values[index] + '/10</td><td>Synthetic example</td></tr>'; }).join("");
    return frame("Adoption dashboard", "Make adoption visible.", "Mimi is the worked example. All people and activity shown here are synthetic, pseudonymous fixtures.", '<div class="v3-dashboard"><div class="v3-radar-wrap"><svg class="v3-radar" viewBox="0 0 300 300" role="img" aria-label="Synthetic adoption radar chart"><polygon points="150,40 254.6,116.1 214.7,238.9 85.3,238.9 45.4,116.1" fill="none" stroke="currentColor" opacity=".25"></polygon><polygon points="150,95 202.3,133.7 182.4,194.4 117.6,194.4 97.7,133.7" fill="none" stroke="currentColor" opacity=".25"></polygon><polygon points="' + points + '" fill="rgba(160,105,77,.22)" stroke="#8c4f59" stroke-width="3"></polygon><text x="150" y="22" text-anchor="middle">K1</text><text x="279" y="119">K2</text><text x="222" y="270">K3</text><text x="78" y="270">K4</text><text x="21" y="119">K5</text></svg><p class="muted">Team outline appears after a real team fixture is selected.</p></div><div class="table-wrap"><table><caption>Mimi, synthetic worked example</caption><thead><tr><th>KPI</th><th>Definition</th><th>Score</th><th>Raw value</th></tr></thead><tbody>' + rows + '</tbody></table><button type="button" class="ghost" id="v3-export-csv">Export CSV</button></div></div><div class="v3-callout"><strong>Overall adoption: 6.8/10.</strong> Adopting with support; targeted coaching is recommended.</div>');
  }
  function aboutPage() {
    return frame("About AIPCI", "Evidence first, human always.", "AIPCI investigates synthetic payroll anomalies, teaches safe working habits, and stops before a person makes a pay decision.", '<div class="v3-about-grid"><article class="card"><h3>Visual pacing</h3><p>Pipeline stages are shown for about 6.5 seconds by default so the handoff is visible. Configure <code>AIPCI_STAGE_SECONDS</code> from 0 to 10 on the backend. Set it to 0 for tests.</p></article><article class="card"><h3>Connections</h3><p>Live payroll systems are not connected. Nmbrs is deliberately disabled. Public sources are read-only and dated. Deel wiki access remains disabled until an approved connector is confirmed.</p></article><article class="card"><h3>Data handling</h3><p>Use synthetic cases and pseudonymous trainee ids. Never paste names, BSNs, IBANs, credentials, payslips, or customer data. A qualified person remains responsible.</p></article></div>');
  }
  function wire() {
    addView("training", trainingPage());
    addView("akai", akaiPage());
    addView("rubric", rubricPage());
    addView("adoption", adoptionPage());
    addView("about", aboutPage());
    document.addEventListener("click", function (event) {
      var choice = event.target.closest("[data-training-choice]");
      if (choice) {
        localStorage.setItem("aipci.training.choice", choice.dataset.trainingChoice);
        var output = document.querySelector("#v3-training-result");
        var selected = TRAINING_OUTPUTS[Number(choice.dataset.trainingChoice)];
        choice.disabled = true; choice.textContent = "Loading...";
        if (output) { output.classList.add("is-loading"); output.innerHTML = "<strong>Loading your training plan...</strong><p>Matching the format to your role and preparing the practical check.</p>"; }
        window.setTimeout(function () {
          choice.textContent = "Selected";
          if (output) { output.classList.remove("is-loading"); output.innerHTML = "<span class=\"academy-eyebrow\">YOUR STARTING MODULE</span><h3>" + esc(selected[1]) + "</h3><p>" + esc(selected[2]) + "</p><div class=\"v3-result-grid\"><div><strong>Practical task</strong><span>" + esc(selected[3]) + "</span></div><div><strong>Handoff</strong><span>Finish by naming the evidence and the person who decides.</span></div><div><strong>Grounding</strong><span>" + esc(selected[4]) + "</span></div></div><button type=\"button\" class=\"primary\" data-page-target=\"akai\">Open the guided activity</button>"; }
        }, 700);
      }
      if (event.target.closest("#v3-training-result [data-page-target]")) { location.hash = "#/akai"; }
      if (event.target.closest("#v3-path")) {
        var style = document.querySelector("#v3-style").value;
        var order = style === "reading" ? [4, 3, 0, 5, 1, 2] : style === "talking" ? [0, 1, 4, 2, 5, 3] : [5, 4, 1, 0, 3, 2];
        var pathOutput = document.querySelector("#v3-path-output");
        var pathButton = event.target.closest("#v3-path"); pathButton.disabled = true; pathButton.textContent = "Building your path...";
        if (pathOutput) pathOutput.innerHTML = "<span class=\"v3-loading\">Loading your personalised learning path...</span>";
        window.setTimeout(function () { pathButton.disabled = false; pathButton.textContent = "Refresh recommendation"; if (pathOutput) pathOutput.innerHTML = "<strong>Recommended order:</strong> " + order.map(function (i) { return esc(TYPES[i][0]); }).join(" &rarr; ") + "<br><span class=\"muted\">Each step ends with a practical check and a named human handoff.</span>"; }, 700);
        localStorage.setItem("aipci.training.path", JSON.stringify(order));
      }
      var stepButton = event.target.closest(".v3-check-step");
      if (stepButton) {
        var step = stepButton.closest("[data-akai-step]");
        var note = step.querySelector("[data-akai-note]");
        if (!note.value.trim()) { step.querySelector(".v3-feedback").textContent = "Add a short answer before continuing. You cannot skip this check."; return; }
        step.dataset.complete = "true";
        stepButton.disabled = true;
        stepButton.textContent = "Checked";
        step.querySelector(".v3-feedback").textContent = "Check recorded. Continue to the next step.";
        var complete = document.querySelectorAll("[data-akai-step][data-complete='true']").length;
        document.querySelector("#v3-akai-progress").style.width = (complete * 10) + "%";
        document.querySelector("#v3-akai-status").textContent = complete + " of 10 checks complete.";
        localStorage.setItem("aipci.akai.completed", String(complete));
      }
      if (event.target.closest("#v3-export-csv")) {
        var csv = "kpi,score\n" + KPIS.map(function (row, i) { return row[0] + "," + [8, 7, 6, 8, 5][i]; }).join("\n");
        var link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); link.download = "aipci-adoption-synthetic.csv"; link.click(); URL.revokeObjectURL(link.href);
      }
    });
  }
  wire();
  window.setTimeout(function () { window.dispatchEvent(new Event("hashchange")); }, 0);
  window.setTimeout(function () {
    var raw = (location.hash || "#/home").replace(/^#\/?/, "");
    var target = { check: "workspace", bb: "chat", training: "training", akai: "akai", rubric: "rubric", adoption: "adoption", about: "about" }[raw] || (raw === "training/akai" ? "akai" : raw === "training/rubric" ? "rubric" : "home");
    var views = document.querySelectorAll("[data-page-view]");
    if (!document.querySelector('[data-page-view="' + target + '"]')) target = "home";
    views.forEach(function (view) { view.hidden = view.dataset.pageView !== target; });
  }, 50);
})();
