(function () {
  "use strict";
  var VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
  function make(tag, className) { var node = document.createElement(tag); if (className) node.className = className; return node; }
  function enhance() {
    var view = document.querySelector(".academy-lesson-view");
    if (!view || view.querySelector(".academy-video")) return;
    var wrap = make("div", "academy-video-wrap");
    var video = document.createElement("video");
    video.className = "academy-video";
    video.controls = true;
    video.preload = "metadata";
    video.setAttribute("aria-label", "Lesson preview video");
    var source = document.createElement("source");
    source.src = VIDEO;
    source.type = "video/mp4";
    video.appendChild(source);
    wrap.appendChild(video);
    view.insertBefore(wrap, view.querySelector(".academy-learning-card"));
    document.querySelectorAll(".player-lesson[data-doc-lesson]").forEach(function (button) {
      button.addEventListener("click", function () {
        document.querySelectorAll(".player-lesson").forEach(function (item) { item.classList.remove("is-current"); });
        button.classList.add("is-current");
        var heading = document.querySelector(".academy-lesson-view h1");
        if (heading) heading.textContent = button.textContent.replace(/^0\d\s*/, "").trim();
      });
    });
  }
  enhance();
  window.addEventListener("hashchange", function () { window.setTimeout(enhance, 20); });
})();
