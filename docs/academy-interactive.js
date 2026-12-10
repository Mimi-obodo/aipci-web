(function () {
  "use strict";
  var VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
  function make(tag, className) { var node = document.createElement(tag); if (className) node.className = className; return node; }
  function enhance() {
    var view = document.querySelector(".academy-lesson-view");
    if (!view) return;
    if (!view.querySelector(".academy-video")) { var wrap = make("div", "academy-video-wrap"); var video = document.createElement("video"); video.className = "academy-video"; video.controls = true; video.preload = "metadata"; video.setAttribute("aria-label", "Lesson preview video"); var source = document.createElement("source"); source.src = VIDEO; source.type = "video/mp4"; video.appendChild(source); wrap.appendChild(video); view.insertBefore(wrap, view.querySelector(".academy-learning-card")); }
    document.querySelectorAll(".player-lesson[data-doc-lesson]").forEach(function (button) {
      button.addEventListener("click", function () {
        document.querySelectorAll(".player-lesson").forEach(function (item) { item.classList.remove("is-current"); });
        button.classList.add("is-current");
        var heading = document.querySelector(".academy-lesson-view h1");
        if (heading) heading.textContent = button.textContent.replace(/^0\d\s*/, "").trim();
      });
    });
    var quiz = document.querySelector("#academy-open-quiz, #academy-doc-quiz");
    if (quiz && !quiz.dataset.quizEnhanced) { quiz.dataset.quizEnhanced = "true"; quiz.addEventListener("click", function () { var box = document.querySelector("#academy-quiz, #academy-doc-quiz-box"); if (!box) return; box.hidden = false; box.innerHTML = '<span class="academy-eyebrow">QUICK CHECK</span><h2>What should you verify first?</h2><div class="academy-quiz-options"><button type="button" class="academy-quiz-option">The period, worker, entity, and approved change</button><button type="button" class="academy-quiz-option">The final answer</button><button type="button" class="academy-quiz-option">A guess</button></div><p id="academy-quiz-feedback" aria-live="polite"></p>'; box.querySelectorAll(".academy-quiz-option").forEach(function (answer, index) { answer.addEventListener("click", function () { box.querySelectorAll(".academy-quiz-option").forEach(function (item) { item.disabled = true; }); answer.classList.add(index === 0 ? "is-correct" : "is-wrong"); box.querySelector("#academy-quiz-feedback").innerHTML = index === 0 ? "<strong>Correct.</strong> Context comes before judgement. Quiz complete." : "<strong>Not quite.</strong> Start with the period, worker, entity, and approved change."; }); }); }); }
  }
  enhance();
  window.addEventListener("hashchange", function () { window.setTimeout(enhance, 20); });
})();
