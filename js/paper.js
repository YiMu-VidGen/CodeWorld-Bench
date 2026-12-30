/* YiMu cover. The split screen and the comparison dialog share the gallery's public clips. */
(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const root = document.documentElement;
  const local = (en, zh) => root.lang === "zh" ? zh : en;
  const mobile = matchMedia("(max-width: 950px)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const saveData = Boolean(navigator.connection?.saveData);

  const nav = $("#nav");
  const burger = $("#navBurger");
  const links = $("#navLinks");
  function hideMenu() {
    links.classList.remove("is-open");
    burger.setAttribute("aria-expanded", "false");
  }
  for (const event of ["pointerdown", "focusin"]) {
    document.addEventListener(event, e => { if (!nav.contains(e.target)) hideMenu(); });
  }
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && links.classList.contains("is-open")) {
      hideMenu();
      burger.focus();
    }
  });
  mobile.addEventListener("change", hideMenu);
  burger.addEventListener("click", e => {
    if (e.detail === 0) requestAnimationFrame(() => {
      if (links.classList.contains("is-open")) links.querySelector("a").focus();
    });
  });
  for (const open of all("#citeOpen, .paper-team")) {
    const dialog = document.getElementById(open.getAttribute("aria-controls"));
    open.addEventListener("click", () => dialog.showModal());
    dialog.querySelector("[data-paper-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", e => {
      if (e.target !== dialog) return;
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
    });
  }

  // The explorer used to be the first screen. Keep its controls in view on entry from a partial scroll.
  const atlas = $("#overview");
  atlas.addEventListener("click", e => {
    if (!e.target.closest("#discover, #focusWorld, #expand7, .portal") || !atlas.classList.contains("open")) return;
    const bounds = atlas.getBoundingClientRect();
    if (Math.abs(bounds.top) > 2) atlas.scrollIntoView({block: "start", behavior: "instant"});
  });

  const camera = $(".paper-cinema");
  const film = $("#cameraFilm");
  const guide = $("#cameraGuide");
  const pair = [film, guide];
  const play = $("#cameraPlay");
  const expand = $("#cameraExpand");
  const progress = $(".camera-track i");
  const split = $("#cameraSplit");
  const guideLabel = $(".label-guide");
  const filmLabel = $(".label-film");
  const cards = all("[data-paper-scene]");
  const clips = new Map(REVIEW.map(c => [c.id, c]));
  const sceneName = $(".camera-scene");
  let active = clips.get(camera.dataset.item);
  let sources = [];
  let inView = false;
  let wantsMotion = !reduced.matches && !saveData;
  let running = false;
  let frame = 0;
  let generation = 0;
  let hoverTimer;
  function positionSplit() {
    const n = split.valueAsNumber;
    camera.style.setProperty("--split", n + "%");
    guideLabel.hidden = n < 25;
    filmLabel.hidden = n > 75;
    split.setAttribute("aria-valuetext", local(
      "Guide " + n + "% · Film " + (100 - n) + "%",
      "引导占 " + n + "%，成片占 " + (100 - n) + "%"));
  }
  function updatePlayButton() {
    const label = running ? local("Pause comparison", "暂停对比") : local("Play comparison", "播放对比");
    play.classList.toggle("is-playing", running);
    camera.classList.toggle("is-active", running);
    play.setAttribute("aria-label", label);
    play.title = label;
  }
  function labelScene() {
    const card = cards.find(item => item.dataset.paperScene === active.id);
    const title = card?.querySelector(".cw-" + root.lang);
    sceneName.textContent = title?.textContent || "";
  }
  function translate() {
    labelScene();
    links.setAttribute("aria-label", local("Sections", "页面导航"));
    burger.setAttribute("aria-label", local("Menu", "菜单"));
    for (const close of all("[data-paper-close]")) close.setAttribute("aria-label", local("Close", "关闭"));
    camera.setAttribute("aria-label", local("Compare the guide and the generated film", "对比引导视频和生成成片"));
    split.setAttribute("aria-label", local("Drag to reveal the guide or film", "拖动分界线对比引导和成片"));
    expand.title = local("Compare all three videos", "打开三路视频对比");
    expand.setAttribute("aria-label", expand.title);
    positionSplit();
    updatePlayButton();
  }
  split.addEventListener("input", positionSplit);
  new MutationObserver(translate).observe(root, { attributes: true, attributeFilter: ["lang"] });
  translate();

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    for (const video of pair) video.pause();
    running = false;
    updatePlayButton();
  }
  // Use the shorter duration of the two videos and the requested shot length.
  function tick() {
    if (!running) return;
    const length = Math.min(active.seconds, film.duration, guide.duration);
    if (length > 0) {
      if (film.ended || guide.ended || film.currentTime >= length - .016) {
        for (const v of pair) v.currentTime = 0;
        playPair();
        return;
      }
      if (!guide.seeking && !film.seeking && Math.abs(film.currentTime - guide.currentTime) > .075) {
        guide.currentTime = film.currentTime;
      }
      progress.style.transform = "scaleX(" + Math.min(film.currentTime / length, 1) + ")";
    }
    frame = requestAnimationFrame(tick);
  }
  function playPair() {
    const id = ++generation;
    cancelAnimationFrame(frame);
    running = true;
    updatePlayButton();
    Promise.all(pair.map(v => v.play())).then(() => {
      if (id === generation) frame = requestAnimationFrame(tick);
    }).catch(() => {
      if (id !== generation) return;
      wantsMotion = false;
      stop();
      if (pair.some(v => v.error)) resetPosters();
    });
  }
  function resetPosters() {
    pair.forEach((v, i) => {
      if (v.hasAttribute("src")) {
        v.removeAttribute("src");
        v.load();
      }
      v.poster = sources[i] + ".jpg";
    });
    progress.style.transform = "scaleX(0)";
  }
  function sync() {
    const visible = inView && !document.hidden && !$("dialog[open]");
    if (!visible || !wantsMotion) {
      if (running) stop();
      return;
    }
    if (running) return;
    pair.forEach((v, i) => {
      v.muted = true;
      if (!v.hasAttribute("src")) v.src = sources[i] + ".mp4";
    });
    playPair();
  }
  function choose(id) {
    if (id === active.id && sources.length) return;
    const c = clips.get(id);
    const movie = c?.movies.Seedance.guided;
    if (!movie) return;
    stop();
    active = c;
    sources = [movie.file, movie.proxy].map(tag => "assets/review/" + tag);
    camera.dataset.item = c.id;
    labelScene();
    resetPosters();
    sync();
  }
  function compare(id) {
    clearTimeout(hoverTimer);
    document.dispatchEvent(new CustomEvent("cw:preview", {detail: {id, play: true}}));
    choose(id);
    sync();
  }
  for (const video of pair) {
    video.addEventListener("error", () => {
      if (!video.error || !video.hasAttribute("src")) return;
      wantsMotion = false;
      stop();
      resetPosters();
    });
  }
  play.addEventListener("click", () => {
    wantsMotion = !running;
    sync();
  });
  expand.addEventListener("click", () => compare(active.id));
  for (const card of cards) {
    const id = card.dataset.paperScene;
    card.addEventListener("click", () => compare(id));
    const preview = () => {
      clearTimeout(hoverTimer);
      if (inView && !saveData && matchMedia("(hover: hover)").matches) {
        hoverTimer = setTimeout(() => { if (inView && !$("dialog[open]")) choose(id); }, 260);
      }
    };
    card.addEventListener("pointerenter", preview);
    card.addEventListener("focus", () => { if (card.matches(":focus-visible")) preview(); });
    for (const event of ["pointerleave", "blur"]) card.addEventListener(event, () => clearTimeout(hoverTimer));
  }
  choose(active.id);
  const opened = new MutationObserver(sync);
  for (const dialog of all("dialog")) opened.observe(dialog, {attributes: true, attributeFilter: ["open"]});
  reduced.addEventListener("change", () => { wantsMotion = !reduced.matches && !saveData; sync(); });
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", sync);
  new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= .12;
    sync();
  }, {threshold: [0, .12]}).observe($(".camera-screen"));
})();
