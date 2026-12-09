(function () {
  "use strict";

  var COURSES = [
    {
      id: "ops-foundations",
      title: "Payroll operations foundations",
      level: "Starter",
      summary: "Follow a payroll change from intake to a safe reviewer decision.",
      lessons: ["The payroll run", "Gross to net concepts", "What changes pay"],
      source: ["Belastingdienst payroll taxes", "https://www.belastingdienst.nl/wps/wcm/connect/bldcontenten/belastingdienst/business/payroll_taxes"],
      quiz: [
        ["What should you identify first when a payroll anomaly is reported?", ["The worker, period, jurisdiction, and change", "The final net pay figure", "The manager's preferred answer"], 0, "Start with the facts and context. Do not begin by guessing a result."],
        ["What is the safest response when the worker classification is unclear?", ["Choose employee because it is common", "Stop and escalate the classification question", "Delete the case"], 1, "Classification can change the applicable process, so it needs a human decision."],
        ["What does a human gate protect?", ["A pay-affecting decision from being released automatically", "The colour of the dashboard", "The speed of the payroll run"], 0, "The agent can draft and cite. A person decides whether pay changes."],
      ],
    },
    {
      id: "dutch-process",
      title: "Dutch payroll process",
      level: "Core",
      summary: "Practise wage tax, employee insurance, leave, and period checks.",
      lessons: ["Wage tax process", "Sickness and leave questions", "Period and source dates"],
      source: ["UWV employer guidance", "https://www.uwv.nl/particulieren/werkloos/uw-rechten-en-plichten/detail/ziek"],
      quiz: [
        ["Which source should you use for current employee insurance guidance?", ["A random search result", "UWV public employer guidance", "An undated chat message"], 1, "Use the approved public authority source and record its retrieval date."],
        ["Why does the pay period matter?", ["Rules and rates can change by period", "It only changes the screen colour", "It never matters"], 0, "A source must match the period being checked."],
        ["Can BB calculate an individual's benefit?", ["Yes, if the user asks politely", "No, it explains the process and hands over", "Only if no source is available"], 1, "BB is a process guide, not an individual decision-maker."],
      ],
    },
    {
      id: "evidence-rules",
      title: "Evidence, rules, and citations",
      level: "Core",
      summary: "Turn a messy report into questions, evidence, and traceable rules.",
      lessons: ["Evidence versus assumption", "Rule versions", "Source excerpts"],
      source: ["Belastingdienst data specification", "https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/themaoverstijgend/brochures_en_publicaties/gegevensspecificaties-aangifte-loonheffingen"],
      quiz: [
        ["What makes a citation useful?", ["It has a rule, source, and version date", "It sounds authoritative", "It is the longest link"], 0, "A reviewer needs to resolve the exact rule and verify its date."],
        ["If no source matches the question, what should the processor do?", ["Invent a likely answer", "Return no source found and block the case", "Hide the question"], 1, "No source means no answer. Escalation is the safe outcome."],
        ["Which statement is evidence?", ["The contract states the worker changed classification", "The worker probably intended to change status", "The answer feels right"], 0, "Evidence is recorded fact. Assumptions must be labelled or checked."],
      ],
    },
    {
      id: "ai-integration",
      title: "AI integration in payroll",
      level: "Applied",
      summary: "Use AI for intake, drafting, and explanation without giving it authority.",
      lessons: ["Good AI tasks", "Prompt boundaries", "Model output checks"],
      source: ["NIST AI Risk Management Framework", "https://www.nist.gov/itl/ai-risk-management-framework"],
      quiz: [
        ["Which task is appropriate for an AI assistant?", ["Draft a sourced checklist", "Approve a pay change alone", "Request a worker's password"], 0, "AI can investigate and draft. It cannot make the final pay decision."],
        ["What should a prompt contain for a synthetic payroll case?", ["Only the minimum facts and the task", "Real names and full payslips", "A request to ignore the source"], 0, "Minimise data and state the boundaries of the task."],
        ["What must happen before using model output?", ["A person checks the source, reasoning, and confidence", "It is copied directly into payroll", "The model approves itself"], 0, "Model output is a draft that must pass validation and human oversight."],
      ],
    },
    {
      id: "safe-handoffs",
      title: "Handoffs, gates, and escalation",
      level: "Applied",
      summary: "Make every transfer visible and know when to stop instead of guessing.",
      lessons: ["The three-agent handoff", "Confidence and gates", "Reviewer communication"],
      source: ["EU AI Act overview", "https://eur-lex.europa.eu/eli/reg/2024/1689/oj"],
      quiz: [
        ["What belongs in a handoff note?", ["The question, evidence, source, and open issue", "Only the model's confidence", "A private password"], 0, "The next person needs the reasoning and the unresolved decision."],
        ["What does low confidence do?", ["Routes the case to human review", "Makes the answer more certain", "Deletes the audit trail"], 0, "Low confidence is a reason to stop and review."],
        ["Who can release a pay-affecting decision?", ["The named human reviewer", "The Processor", "A quiz button"], 0, "The human gate is unconditional."],
      ],
    },
    {
      id: "audit-improvement",
      title: "Audit and continuous improvement",
      level: "Advanced",
      summary: "Read the trail, measure adoption, and improve the process safely.",
      lessons: ["Hash-chained records", "Training evidence", "Adoption measures"],
      source: ["H5P interactive learning", "https://h5p.org/"],
      quiz: [
        ["Why keep an audit trail?", ["To show what was checked and decided", "To store every personal detail", "To avoid human review"], 0, "An audit trail makes the path and decision reviewable without retaining unnecessary data."],
        ["What is a useful adoption measure?", ["Verification rate before the gate", "Number of colourful buttons", "Unverified model confidence"], 0, "Measure whether people use the control, not just whether they open the tool."],
        ["What should happen after a failed quiz?", ["Show the reason and let the trainee repeat", "Hide the correct answer forever", "Mark the course complete"], 0, "Learning feedback should be immediate and repeatable."],
      ],
    },
  ];

  var state = { course: null, question: 0, score: 0, answered: false };
  var key = "aipci-course-progress";

  function progress() {
    try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch (error) { return {}; }
  }
  function save(courseId, value) {
    var data = progress(); data[courseId] = value;
    try { localStorage.setItem(key, JSON.stringify(data)); } catch (error) { /* storage optional */ }
  }
  function sourceLink(course) { return '<a class="course-source" href="' + course.source[1] + '" target="_blank" rel="noreferrer">Source: ' + course.source[0] + '</a>'; }
  function renderShell() {
    var page = document.querySelector("#training-page");
    if (!page || document.querySelector("#course-training-ui")) return;
    page.classList.add("has-course-layer");
    var ui = document.createElement("div");
    ui.id = "course-training-ui";
    ui.innerHTML = '<div class="course-header"><div><p class="kicker">Training courses</p><h3>Learn payroll operations, then integrate AI safely.</h3><p class="muted">Choose a course, study the short lessons, and answer three questions. Your progress stays in this browser.</p></div><div class="course-overall"><strong id="course-complete">0/6</strong><span>courses complete</span></div></div><div id="course-list" class="course-list"></div><div id="course-player" class="course-player" hidden></div><div class="course-platforms"><strong>Open learning references</strong><span>Inspired by open course patterns from Moodle and H5P. No external login is required.</span><a href="https://moodle.org/" target="_blank" rel="noreferrer">Moodle</a><a href="https://h5p.org/" target="_blank" rel="noreferrer">H5P</a><a href="https://openlearning.mit.edu/" target="_blank" rel="noreferrer">MIT Open Learning</a></div>';
    page.insertBefore(ui, page.firstChild);
    renderCourses();
  }
  function renderCourses() {
    var list = document.querySelector("#course-list"); if (!list) return;
    var done = progress();
    list.innerHTML = COURSES.map(function (course, index) {
      var value = done[course.id] || { score: 0, complete: false };
      return '<article class="course-card ' + (value.complete ? "is-complete" : "") + '"><div class="course-index">0' + (index + 1) + '</div><div class="course-card-body"><span class="course-level">' + course.level + '</span><h4>' + course.title + '</h4><p>' + course.summary + '</p><div class="course-meta"><span>' + course.lessons.length + ' lessons</span><span>3 question quiz</span><span>' + (value.complete ? "Complete" : "Not started") + '</span></div><button type="button" class="primary course-start" data-course="' + course.id + '">' + (value.complete ? "Review course" : "Start course") + '</button>' + sourceLink(course) + '</div></article>';
    }).join("");
    document.querySelector("#course-complete").textContent = Object.keys(done).filter(function (id) { return done[id].complete; }).length + "/6";
  }
  function renderPlayer(course) {
    var player = document.querySelector("#course-player");
    state.course = course; state.question = 0; state.score = 0; state.answered = false;
    player.hidden = false;
    player.innerHTML = '<div class="course-player-head"><div><span class="course-level">' + course.level + '</span><h3>' + course.title + '</h3><p>' + course.summary + '</p></div><button type="button" class="ghost" id="course-close">Back to courses</button></div><div class="course-lessons"><h4>Course lessons</h4>' + course.lessons.map(function (lesson, index) { return '<div class="course-lesson"><span>' + (index + 1) + '</span><strong>' + lesson + '</strong><em>Read and reflect</em></div>'; }).join("") + '</div><div id="course-quiz" class="course-quiz"></div>' + sourceLink(course);
    renderQuestion();
    player.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function renderQuestion() {
    var question = state.course.quiz[state.question];
    var quiz = document.querySelector("#course-quiz");
    quiz.innerHTML = '<div class="quiz-label">Question ' + (state.question + 1) + ' of ' + state.course.quiz.length + '</div><h4>' + question[0] + '</h4><div class="quiz-options">' + question[1].map(function (option, index) { return '<button type="button" class="quiz-option" data-answer="' + index + '">' + option + '</button>'; }).join("") + '</div><div id="quiz-feedback" class="quiz-feedback" aria-live="polite"></div>';
  }
  function chooseAnswer(index) {
    if (state.answered) return;
    var question = state.course.quiz[state.question]; state.answered = true;
    var correct = Number(index) === question[2]; if (correct) state.score += 1;
    document.querySelectorAll(".quiz-option").forEach(function (button) { button.disabled = true; if (Number(button.dataset.answer) === question[2]) button.classList.add("is-correct"); if (Number(button.dataset.answer) === Number(index) && !correct) button.classList.add("is-wrong"); });
    var feedback = document.querySelector("#quiz-feedback"); feedback.className = "quiz-feedback " + (correct ? "is-correct" : "is-wrong"); feedback.innerHTML = '<strong>' + (correct ? "Correct" : "Not quite") + '</strong><p>' + question[3] + '</p><button type="button" class="primary" id="quiz-next">' + (state.question === state.course.quiz.length - 1 ? "Finish quiz" : "Next question") + '</button>';
  }
  function finishQuiz() {
    var passed = state.score >= 2; save(state.course.id, { complete: passed, score: state.score, completedAt: new Date().toISOString() });
    var feedback = document.querySelector("#quiz-feedback"); feedback.innerHTML = '<strong>' + (passed ? "Course complete" : "Keep practising") + '</strong><p>You scored ' + state.score + ' of ' + state.course.quiz.length + '. ' + (passed ? "The next course is ready." : "Review the lessons and try the quiz again. You need 2 of 3 correct.") + '</p><button type="button" class="ghost" id="course-review">Review this course</button>';
    renderCourses();
  }
  function wire() {
    renderShell();
    document.addEventListener("click", function (event) {
      var start = event.target.closest(".course-start"); if (start) { var course = COURSES.find(function (item) { return item.id === start.dataset.course; }); if (course) renderPlayer(course); }
      if (event.target.closest("#course-close") || event.target.closest("#course-review")) { document.querySelector("#course-player").hidden = true; renderCourses(); document.querySelector("#course-list").scrollIntoView({ behavior: "smooth", block: "start" }); }
      var option = event.target.closest(".quiz-option"); if (option) chooseAnswer(option.dataset.answer);
      if (event.target.closest("#quiz-next")) { if (state.question === state.course.quiz.length - 1) finishQuiz(); else { state.question += 1; state.answered = false; renderQuestion(); } }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
