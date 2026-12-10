(function () {
  "use strict";
  var VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
  function make(tag, className, text) { var node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; }
  function enhancePlayer() {
    var view = document.querySelector(".academy-lesson-view"); if (!view) return;
    if (!view.querySelector(".academy-video")) {
      var wrap = make("div", "academy-video-wrap");
      var video = document.createElement("video"); video.className = "academy-video"; video.controls = true; video.preload = "metadata"; video.setAttribute("aria-label", "Lesson preview video");
      var source = document.createElement("source"); source.src = VIDEO; source.type = "video/mp4"; video.appendChild(source); wrap.appendChild(video); view.insertBefore(wrap, view.querySelector(".academy-learning-card"));
    }
    var lessons = Array.from(document.querySelectorAll(".academy-player-layout aside .player-lesson[data-lesson]"));
    lessons.forEach(function (button) { if (button.dataset.enhanced) return; button.dataset.enhanced = "true"; button.addEventListener("click", function () { lessons.forEach(function (item) { item.classList.remove("is-current"); }); button.classList.add("is-current"); var heading = document.querySelector(".academy-lesson-view h1"); var label = document.querySelector(".academy-lesson-view .academy-eyebrow"); if (heading) heading.textContent = button.textContent.replace(/^0\d\s*/, "").trim(); if (label) label.textContent = "LESSON 0" + (Number(button.dataset.lesson) + 1); }); });
  }
  function enhanceDocsPlayer() {
    document.querySelectorAll(".academy-player-layout aside .player-lesson:not([data-lesson])").forEach(function (node, index) { if (node.classList.contains("player-quiz-link")) return; node.dataset.lesson = String(index); node.setAttribute("role", "button"); node.tabIndex = 0; });
  }
  function enhanceQuiz() {
    var button = document.querySelector("#academy-open-quiz, #academy-doc-quiz");
    if (!button || button.dataset.quizEnhanced) return;
    button.dataset.quizEnhanced = "true";
    button.addEventListener("click", function () {
      var box = document.querySelector("#academy-quiz, #academy-doc-quiz-box");
      if (!box) return;
      var questions = [
        ["What should you verify first in a payroll case?", ["The period, worker, entity, and approved change", "The final answer", "A guess"], 0, "Context comes before judgement."],
        ["What should an AI assistant do with an unclear source?", ["Invent a likely answer", "Say it is unresolved and request a human check", "Hide the question"], 1, "A missing source is a reason to stop, not fill the gap."],
        ["Who decides a pay-affecting outcome?", ["The model", "The Processor", "A named human reviewer"], 2, "The human gate remains the final authority."],
      ];
      var index = 0;
      function renderQuestion() {
        var q = questions[index];
        box.hidden = false;
        box.innerHTML = '<span class="academy-eyebrow">QUESTION ' + (index + 1) + ' OF ' + questions.length + '</span><h2>' + q[0] + '</h2><div class="academy-quiz-options">' + q[1].map(function (answer, i) { return '<button type="button" class="academy-quiz-option" data-quiz-answer="' + i + '">' + answer + '</button>'; }).join("") + '</div><p id="academy-quiz-feedback" aria-live="polite"></p>';
        box.querySelectorAll("[data-quiz-answer]").forEach(function (answer) { answer.addEventListener("click", function () { var correct = Number(answer.dataset.quizAnswer) === q[2]; box.querySelectorAll("[data-quiz-answer]").forEach(function (item) { item.disabled = true; if (Number(item.dataset.quizAnswer) === q[2]) item.classList.add("is-correct"); }); if (!correct) answer.classList.add("is-wrong"); var feedback = box.querySelector("#academy-quiz-feedback"); feedback.innerHTML = (correct ? "<strong>Correct.</strong> " : "<strong>Not quite.</strong> ") + q[3] + (index < questions.length - 1 ? ' <button type="button" class="academy-quiz-next">Next question</button>' : " <strong>Quiz complete.</strong>"); var next = box.querySelector(".academy-quiz-next"); if (next) next.addEventListener("click", function () { index += 1; renderQuestion(); }); }); });
      }
      renderQuestion();
    });
  }
  function enhance() { enhanceDocsPlayer(); enhancePlayer(); enhanceQuiz(); }
  enhance(); window.addEventListener("hashchange", function () { window.setTimeout(enhance, 20); });
})();
