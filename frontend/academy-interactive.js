(function () {
  "use strict";
  var VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
  function make(tag, className, text) { var node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; }
  function enhanceCurriculum() {
    document.querySelectorAll(".academy-curriculum").forEach(function (list) {
      if (list.dataset.enhanced) return;
      list.dataset.enhanced = "true";
      Array.from(list.children).forEach(function (row, index) {
        var details = document.createElement("details"); details.className = "academy-curriculum-item";
        var summary = document.createElement("summary"); summary.innerHTML = row.innerHTML; details.appendChild(summary);
        var body = make("div", "academy-curriculum-body", "This lesson combines a short explanation, a practical payroll check, and immediate feedback.");
        var start = make("a", "academy-lesson-start", "Open lesson in player ↗");
        var hash = location.hash.split("/"); var slug = hash[3] || "payroll-foundations";
        start.href = "#/academy/course/" + slug + "/learn?lesson=" + index; start.target = "_blank"; start.rel = "noopener";
        body.appendChild(start); details.appendChild(body); list.replaceChild(details, row);
      });
    });
  }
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
  function enhance() { enhanceCurriculum(); enhanceDocsPlayer(); enhancePlayer(); }
  enhance(); window.addEventListener("hashchange", function () { window.setTimeout(enhance, 20); });
})();
