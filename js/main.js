/* CW-Bench homepage behaviour. Vanilla JS, no build step. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let lang = "en";
  try { lang = localStorage.getItem("cwbench-lang") || lang; } catch {}
  if (lang !== "zh" && lang !== "en") lang = "en";

  const t = (key) => {
    const d = (CW.I18N[lang] || {})[key];
    if (d != null) return d;
    const e = CW.I18N.en[key];
    return e != null ? e : key;
  };

  /* ---------------- language ---------------- */
  const i18nNodes = () => $$("[data-i18n], [data-i18n-html]");

  function cacheEnglish() {
    i18nNodes().forEach((el) => {
      if (!("en" in el.dataset)) el.dataset.en = el.innerHTML;
    });
  }

  function applyLanguage(next, rerender = true) {
    // Keep the current chapter in view when translated paragraphs change height.
    const pin = rerender && [...document.querySelectorAll("main > section, #paperResults article, footer")].reverse()
      .find(el => el.getBoundingClientRect().top <= innerHeight * .30 && el.getBoundingClientRect().bottom > innerHeight * .30);
    const before = pin && pin.getBoundingClientRect().top;
    lang = next;
    document.documentElement.lang = next;
    try {
      if (rerender) {
        localStorage.setItem("cwbench-lang", next);
        const url = new URL(location.href);
        if (url.searchParams.has("lang")) {
          url.searchParams.set("lang", next);
          history.replaceState(history.state, "", url);
        }
      }
    } catch {}
    i18nNodes().forEach((el) => {
      const key = el.dataset.i18n || el.dataset.i18nHtml;
      if (!key) return;
      if (next === "en") {
        el.innerHTML = el.dataset.en;
      } else {
        const v = (CW.I18N.zh || {})[key];
        el.innerHTML = v != null ? v : el.dataset.en;
      }
    });
    $("#dotField").setAttribute("aria-label", next === "zh" ? "77 部影片终态达标，31 部有过程错误" : "77 films with the selected end state, including 31 process errors");
    $("#langSwitch").setAttribute("aria-label", next === "zh" ? "Switch to English" : "切换到中文");
    updateThemeLabel();
    if (rerender) renderDynamic();
    if (pin) requestAnimationFrame(() => {
      const anchor = document.getElementById(pin.id);
      if (anchor) window.scrollBy({top:anchor.getBoundingClientRect().top - before,behavior:"instant"});
    });

  }

  /* ---------------- media helpers ---------------- */

  const media = (path) => path;

  function attach(v) {
    if (!v || !v.dataset.src) return;
    v.src = media(v.dataset.src);
    v.removeAttribute("data-src");
    v.load();
  }
  function playQuiet(v) {
    if (!v) return;
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  }
  function playWhenReady(v) {
    if (!v) return;
    if (v.readyState >= 2) playQuiet(v);
    else v.addEventListener("loadeddata", () => playQuiet(v), { once: true });
  }

  /* ---------------- case reel (split pairs) ---------------- */
  function pairSplitMeta(pair) {
    if (pair.kind === "render") return { label: t("split.render"), bottom: t("strip.render") };
    if (pair.kind === "author") return { label: t("split.author"), bottom: t("strip.film") };
    return { label: t("split.direct"), bottom: t("strip.film") };
  }

  function bindPairSync(videos) {
    const [lead, follow] = videos;
    if (!lead || !follow) return;
    lead.addEventListener("timeupdate", () => {
      if (follow.readyState < 1) return;
      const target = lead.currentTime;
      if (Math.abs(follow.currentTime - target) <= 0.12) return;
      // Only seek inside a range the decoder can actually reach; a seek into
      // unbuffered media restarts the clip from zero on servers without ranges.
      const s = follow.seekable;
      for (let i = 0; i < s.length; i++) {
        if (target >= s.start(i) - 0.05 && target <= s.end(i) - 0.05) {
          follow.currentTime = target;
          break;
        }
      }
    });
  }

  /* White-proxy detail levels. Only cases whose r01 LOD re-render matches the
     current task duration carry the switch; CAM-004 and S32 stay fine-only. */
  const LOD_CASES = new Set(["SP-FB-01", "UE50-042", "UE50-015", "UE50-046"]);
  const LOD_LEVELS = ["fine", "mid", "coarse"];
  const LOD_SHORT = { fine: "F", mid: "M", coarse: "C" };

  function pairLeftMedia(code) {
    const at = (suffix) => ({ src: `assets/video/${code}-white${suffix}.mp4`, poster: `assets/video/${code}-white${suffix}.jpg` });
    const left = at("");
    if (!LOD_CASES.has(code)) return { left, lods: { fine: left }, leftLevel: "fine" };
    return {
      left,
      lods: { fine: at("-fine"), mid: at("-mid"), coarse: at("-coarse") },
      leftLevel: "fine"
    };
  }

  function pairLods(pair) { return pair.lods || { fine: pair.left }; }
  function hasLod(pair) { return Object.keys(pairLods(pair)).length > 1; }
  function lodMedia(pair, level) { return pairLods(pair)[level] || pair.left; }

  function lodLevelLabel(pair, level) {
    if (!hasLod(pair)) return t("split.white");
    if (level === "mid") return t("split.whiteMid");
    if (level === "coarse") return t("split.whiteCoarse");
    return t("split.whiteFine");
  }

  function lodSwitchMarkup(pair) {
    if (!hasLod(pair)) return "";
    const levels = LOD_LEVELS.filter((lv) => pairLods(pair)[lv]);
    const active = pairLods(pair)[pair.leftLevel] ? pair.leftLevel : "fine";
    return `<div class="lod-switch" role="group" aria-label="${t("lod.label")}">
      <span class="lod-name">${t("lod.label")}</span>
      ${levels.map((lv) => `<button type="button" class="lod-btn${lv === active ? " is-active" : ""}" data-lod="${lv}" aria-pressed="${lv === active}" title="${t(`lod.${lv}Title`)}" aria-label="${t(`lod.${lv}Title`)}">${LOD_SHORT[lv]}</button>`).join("")}
    </div>`;
  }

  function updateLodButtons(scope, active) {
    $$(".lod-btn", scope).forEach((b) => {
      const on = b.dataset.lod === active;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function splitMarkup(pair, level) {
    const meta = pairSplitMeta(pair);
    const lv = level && pairLods(pair)[level] ? level : null;
    const left = lv ? lodMedia(pair, lv) : pair.left;
    const lab = lv ? lodLevelLabel(pair, lv) : t("split.white");
    return `
      <video class="split-left"${lv ? ` data-lod="${lv}"` : ""} muted loop playsinline preload="none" data-preview="${media(left.poster)}" data-src="${media(left.src)}" aria-hidden="true"></video>
      <div class="split-right"><video muted loop playsinline preload="none" data-preview="${media(pair.right.poster)}" data-src="${media(pair.right.src)}" aria-hidden="true"></video></div>
      <span class="split-line" aria-hidden="true"></span>
      <span class="split-grip" data-cursor-label="DRAG" aria-hidden="true"><i></i></span>
      <span class="split-lab left">${lab}</span>
      <span class="split-lab right">${meta.label}</span>`;
  }

  /* ---------------- draggable split grips (gallery cards) ---------------- */
  const SPLIT_MIN = 4;
  const SPLIT_MAX = 96;

  function clampSplit(value) {
    return Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, Number.isFinite(value) ? value : 50));
  }

  function splitSurface(card) {
    return card.querySelector(".g-split") || card;
  }

  function splitFromX(card, clientX) {
    const r = splitSurface(card).getBoundingClientRect();
    if (!r.width) return 50;
    return ((clientX - r.left) / r.width) * 100;
  }

  function setCardSplit(card, pct) {
    const value = clampSplit(pct);
    card.style.setProperty("--split", `${value}%`);
    return value;
  }

  function initSplitDrag() {
    let card = null;
    let pointerId = null;
    let skipClick = false;

    const endDrag = () => {
      if (card) card.classList.remove("is-dragging");
      card = null;
      pointerId = null;
    };

    document.addEventListener("pointerdown", (e) => {
      const grip = e.target instanceof Element ? e.target.closest(".split-grip") : null;
      if (!grip) { skipClick = false; return; }
      if (e.button > 0) return;
      const host = grip.closest(".pair-card");
      if (!host) return;
      card = host;
      pointerId = e.pointerId;
      skipClick = true;
      host.classList.add("is-dragging");
      setCardSplit(host, splitFromX(host, e.clientX));
      try { grip.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });

    document.addEventListener("pointermove", (e) => {
      if (!card || e.pointerId !== pointerId) return;
      setCardSplit(card, splitFromX(card, e.clientX));
      e.preventDefault();
    }, { passive: false });

    const finish = (e) => {
      if (!card || e.pointerId !== pointerId) return;
      endDrag();
      // Drop the click that follows this gesture; reset in case none arrives.
      setTimeout(() => { skipClick = false; }, 0);
    };
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    window.addEventListener("blur", endDrag);

    document.addEventListener("click", (e) => {
      if (!skipClick) return;
      skipClick = false;
      if (!(e.target instanceof Element) || !e.target.closest(".pair-card")) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    document.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest(".lod-switch")) return;
      const host = e.target instanceof Element && e.target.closest(".pair-card");
      if (!host) return;
      const current = parseFloat(host.style.getPropertyValue("--split")) || 50;
      e.preventDefault();
      if (e.key === "Home") setCardSplit(host, SPLIT_MIN);
      else if (e.key === "End") setCardSplit(host, SPLIT_MAX);
      else setCardSplit(host, current + (e.key === "ArrowRight" ? 2 : -2));
    });
  }

  /* ---------------- nav / progress / reveal ---------------- */
  const nav = $("#nav");
  const progress = $("#navProgress");
  const navLinks = $$("#navLinks a");

  function buildRail() {
    const rail = $("#sectionRail");
    if (!rail) return;
    rail.innerHTML = "";
    $$("#navLinks a").forEach((a, i) => {
      const href = a.getAttribute("href");
      const el = document.querySelector(href);
      if (!el) return;
      const link = document.createElement("a");
      link.href = href;
      link.setAttribute("aria-label", a.querySelector(".cw-" + lang).textContent.trim());
      link.innerHTML = `<span class="rail-dot"></span>`;
      link.addEventListener("click", (e) => {
        e.preventDefault();
        el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      });
      rail.appendChild(link);
    });
  }

  function updateChrome() {
    const y = window.scrollY + window.innerHeight * 0.38;
    let current = navLinks[0];
    navLinks.forEach((a) => {
      const el = document.querySelector(a.getAttribute("href"));
      if (el && el.getBoundingClientRect().top + window.scrollY <= y) current = a;
    });
    navLinks.forEach(a => {
      a.classList.toggle("is-current", a === current);
      if (a === current) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    });
    const currentHref = current?.getAttribute("href");
    $$("#sectionRail a").forEach((a) => a.classList.toggle("is-current", a.getAttribute("href") === currentHref));

  }

  function initSpotlight() {
    document.addEventListener("pointermove", (e) => {
      const card = e.target instanceof Element ? e.target.closest(".g-card") : null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  }

  function initScroll() {
    const heroEl = $("#paper");
    const onScroll = () => {
      const y = window.scrollY;
      nav.classList.toggle("is-scrolled", y > 40);
      document.body.classList.toggle("on-paper", heroEl.getBoundingClientRect().bottom > innerHeight * .38);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = `${max > 0 ? Math.min(100, (y / max) * 100) : 0}%`;
      updateChrome();
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
  }

  function initReveal() {
    const nodes = $$(".reveal");
    if (reduceMotion) { nodes.forEach((n) => n.classList.add("in")); return; }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );
    nodes.forEach((n) => io.observe(n));

    // Fallback for scroll restoration and browsers that throttle observers:
    // anything actually on screen becomes visible.
    let ticking = false;
    const sweep = () => {
      ticking = false;
      const h = window.innerHeight;
      nodes.forEach((n) => {
        if (n.classList.contains("in")) return;
        const r = n.getBoundingClientRect();
        if (r.top < h * 0.96 && r.bottom > 0) {
          n.classList.add("in");
          io.unobserve(n);
        }
      });
    };
    const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(sweep); } };
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue, { passive: true });
    document.addEventListener("visibilitychange", queue);
    setTimeout(sweep, 400);
    let lastY = window.scrollY;
    const poll = setInterval(() => {
      if (Math.abs(window.scrollY - lastY) > 2) { lastY = window.scrollY; sweep(); }
    }, 350);
    setTimeout(() => clearInterval(poll), 60000);
  }

  /* ---------------- pipeline stages ---------------- */
  const stageCaps = ["pipe.cap0", "stage.cap1", "stage.cap2", "stage.cap3", "stage.cap4", "stage.cap5"];
  let stagePaused = reduceMotion;
  const local = (en, zh) => lang === "zh" ? zh : en;

  function renderChecks() {
    const football = PAIRED.find(c => c.id === "SP-FB-01");
    const films = ["direct", "gt", "gpt-6.2-sol"].map(source =>
      football.rows.find(r => r.src === source && r.level === (source === "direct" ? "direct" : "fine")).films.Seedance
    );
    const sources = local(["Direct","Author","GPT-6.2 Sol"],["直生","作者引导","GPT-6.2 Sol"]);
    const labels = local(
      ["First frame","Fixed camera","Roles","Lineup","Two passes","Early run","Carry & shoot","Goalkeeper","Goal line"],
      ["首帧","固定宽景","人数与角色","站位","两次传接","提前启动","推进与射门","门将反应","整球过线"]
    );
    const questions = Object.keys(football.labels).map((key,i) => local(labels[i],football.labels[key]));
    const verdict = { "N/A": "N/A", PASS: "✓", FAIL: "×", UNKNOWN: "?", PLAYBACK: "—" };
    const label = local(
      {PLAYBACK:"No archived verdict",PASS:"Pass",FAIL:"Fail",UNKNOWN:"Unresolved","N/A":"N/A"},
      {PLAYBACK:"无存档判定",PASS:"通过",FAIL:"失败",UNKNOWN:"未决","N/A":"不适用"}
    );
    const rows = Object.keys(football.labels).map((key,i) => {
      const cells = films.map(f => {
        const status = f.scores?.[key]?.[0] || "PLAYBACK";
        return `<td class="${status}" aria-label="${label[status]}" title="${label[status]}">${verdict[status]}</td>`;
      }).join("");
      return `<tr><th scope="row"><button>${labels[i]} ↗</button></th>${cells}</tr>`;
    });
    $("#checks").innerHTML = `<table><thead><tr><th>${local("Three against two","三打二")}</th><th>${local("Direct","直生")}</th>
      <th>${local("Author","作者引导")}</th><th>${local("Sol · replay","Sol · 回放")}</th></tr></thead>
      <tbody>${rows.join("")}</tbody></table>`;
    $$("#checks tbody tr").forEach((tr, i) => {
      tr.onclick = () => {
        const key = Object.keys(football.labels)[i];
        const times = films[0].scores[key][1].filter(t => films[1].scores[key][1].includes(t));
        if (!times.length) times.push(...films[0].scores[key][1], ...films[1].scores[key][1]);
        const start = times[Math.floor(times.length / 2)] ?? 0;
        $("#reviewTitle").textContent = questions[i];
        $("#reviewFrames").innerHTML = films.map((film,j) => {
          const status = film.scores?.[key]?.[0] || "PLAYBACK";
          return `<figure><video muted playsinline preload="auto" src="assets/${film.media}.mp4"></video>
            <figcaption>${sources[j]}<span class="${status}">${verdict[status]} ${label[status]}</span></figcaption>
            <div class="paper-score">${local("Paper Task","论文任务分")} · ${window.paperFilmScore(film.media) ?? "—"}</div></figure>`;
        }).join("");
        $("#replays").showModal();
        setReviewTime(start);
      };
    });
  }

  let reviewFrame;
  const reviewVideos = () => $$("#reviewFrames video");
  function reviewClock(t) {
    $("#reviewTime").value = t;
    $("#reviewClock").textContent = t.toFixed(2) + " s";
  }
  function pauseReview() {
    cancelAnimationFrame(reviewFrame);
    reviewVideos().forEach(v => v.pause());
    $("#reviewPlay").textContent = local("Play","播放");
  }
  function setReviewTime(t) {
    pauseReview();
    reviewVideos().forEach(v => v.currentTime = t);
    reviewClock(t);
  }
  function initReview() {
    const dlg = $("#replays");
    $("#reviewTime").oninput = e => setReviewTime(e.target.valueAsNumber);
    $("#reviewPlay").onclick = () => {
      const videos = reviewVideos();
      const leader = videos[0];
      if (!leader.paused) { setReviewTime(leader.currentTime); return; }
      if (leader.currentTime >= 5.99) setReviewTime(0);
      videos.forEach(playQuiet);
      $("#reviewPlay").textContent = local("Pause","暂停");
      const tick = () => {
        const t = leader.currentTime;
        if (t >= 6 || leader.ended) { setReviewTime(6); return; }
        for (const v of videos.slice(1)) {
          if (!v.seeking && Math.abs(v.currentTime - t) > .08) v.currentTime = t;
        }
        reviewClock(t);
        reviewFrame = requestAnimationFrame(tick);
      };
      reviewFrame = requestAnimationFrame(tick);
    };
    $("#reviewClose").onclick = () => dlg.close();
    dlg.onclose = () => { pauseReview(); $("#reviewFrames").replaceChildren(); };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && dlg.open) pauseReview();
    });
  }

  function stageControl() {
    const v = activeStageVideo(), btn = $("#stagePlay");
    btn.hidden = !v;
    btn.textContent = v?.paused ? "▶" : "Ⅱ";
    btn.setAttribute("aria-label", v?.paused ? local("Play","播放") : local("Pause","暂停"));
  }
  let currentStage = 0;
  let stageInView = true;

  function activeStageVideo() {
    const shot = $$(".stage-shot")[currentStage];
    return shot && shot.tagName === "VIDEO" ? shot : null;
  }

  function syncStagePlayback() {
    $$(".stage-video").forEach((v) => { if (v !== activeStageVideo()) v.pause(); });
    const v = activeStageVideo();
    if (v) {
      if (stagePaused || !stageInView || document.hidden) v.pause();
      else { attach(v); playQuiet(v); }
    }
    stageControl();
  }

  function setStage(i) {
    currentStage = i;
    $$(".stage-tab").forEach((b, idx) => {
      b.classList.toggle("is-active", idx === i);
      b.setAttribute("aria-selected", String(idx === i));
    });
    $$(".stage-shot").forEach((shot, idx) => shot.classList.toggle("is-active", idx === i));
    $$(".stage-panel").forEach((p, idx) => p.classList.toggle("is-active", idx === i));
    const badge = $("#stageBadge");
    badge.textContent = `0${i+1} / 06`;
    $("#stageCap").textContent = t(stageCaps[i]);
    $(".stage-media").classList.toggle("scoring", i === 5);
    $("#checks").inert = i !== 5;
    if (i === 5) renderChecks();
    $("#stageNext").textContent = i === 5 ? local("Replay  ↺","重新查看  ↺") :
      local("Next  ·  ","下一步  ·  ") + $(".stage-tab[data-stage='" + (i+1) + "'] b").textContent + "  →";
    syncStagePlayback();
  }

  function initStages() {
    $("#stageNext").onclick = () => setStage((currentStage + 1) % stageCaps.length);
    $("#stagePlay").onclick = () => {
      stagePaused = !activeStageVideo().paused;
      syncStagePlayback();
    };
    $$(".stage-video").forEach(v => {
      v.onpause = stageControl;
      v.onplay = stageControl;
    });
    const tabs = $$(".stage-tab");
    tabs.forEach((btn) => btn.addEventListener("click", () => setStage(Number(btn.dataset.stage))));
    const rail = $(".stage-rail");
    rail.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const next = (currentStage + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      setStage(next);
      tabs[next].focus();
    });
    const shell = $(".stage-shell");
    if (shell) {
      new IntersectionObserver(
        (entries) => {
          stageInView = entries.some((e) => e.isIntersecting);
          syncStagePlayback();
        },
        { threshold: 0.15 }
      ).observe(shell);
    }
    document.addEventListener("visibilitychange", syncStagePlayback);
  }

  function initDiagrams() {
    const extras = $$(".extra");
    if (document.documentElement.classList.contains("is-static")) extras.forEach(el => el.open = true);
    let collapsed;
    window.addEventListener("beforeprint", () => {
      collapsed = extras.filter(el => !el.open);
      collapsed.forEach(el => el.open = true);
    });
    window.addEventListener("afterprint", () => collapsed?.forEach(el => el.open = false));
    $$("[data-fig-stage]").forEach((node) => {
      node.addEventListener("click", () => {
        setStage(Number(node.dataset.figStage));
        $(".stage-shell").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      });
    });
  }

  /* ---------------- compare (master timeline) ---------------- */
  const compare = {
    shell: $("#compareShell"),
    vids: $$(".cmp-tile video"),
    leader: null,
    playing: false,
    loaded: false,
    raf: 0
  };

  function fmt(s) { return `${s.toFixed(2)} s`; }

  function loadCompare() {
    if (compare.loaded) return;
    compare.loaded = true;
    compare.vids.forEach((v) => {
      attach(v);
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
    });
    compare.leader = compare.vids[0];
    compare.leader.addEventListener("timeupdate", () => {
      const time = compare.leader.currentTime;
      $("#cmpScrub").value = String(time);
      markCue(time);

      $$(".cmp-tile [data-tc]").forEach((el) => (el.textContent = fmt(time)));
    });
    compare.leader.addEventListener("loadedmetadata", () => {
      const d = compare.leader.duration || 14.75;
      $("#cmpScrub").max = String(d);
      syncTick();
    });
  }

  function syncTick() {
    cancelAnimationFrame(compare.raf);
    if (!compare.playing) return;
    const step = () => {
      if (!compare.playing || !compare.leader) return;
      if (compare.leader.readyState >= 2) {
        const ref = compare.leader.currentTime;
        let lag = false;
        compare.vids.forEach((v) => {
          if (v === compare.leader || v.readyState < 2) return;
          if (Math.abs(v.currentTime - ref) > 0.18) v.currentTime = ref;
          if (Math.abs(v.currentTime - ref) > 0.06) lag = true;
        });
        const dot = $("#syncDot");
        dot.classList.toggle("lag", lag);
        $("#syncLabel").textContent = lag ? (lang === "zh" ? "正在对齐" : "aligning") : (lang === "zh" ? "3 / 3 同步" : "3 / 3 synced");
      }
      compare.raf = requestAnimationFrame(step);
    };
    compare.raf = requestAnimationFrame(step);
  }

  function cmpPlay() {
    if (!compare.loaded) loadCompare();
    compare.playing = true;
    $("#cmpPlay").classList.add("is-playing");
    $("#cmpPlay").setAttribute("aria-label", lang === "zh" ? "暂停" : "Pause");
    compare.vids.forEach((v) => { if (v.readyState < 2) v.load(); playQuiet(v); });
    syncTick();
  }
  function cmpPause() {
    compare.playing = false;
    cancelAnimationFrame(compare.raf);
    $("#cmpPlay").classList.remove("is-playing");
    $("#cmpPlay").setAttribute("aria-label", lang === "zh" ? "播放" : "Play");
    compare.vids.forEach((v) => v.pause());
  }
  function cmpSeek(time) {
    if (!compare.loaded) loadCompare();
    compare.vids.forEach((v) => {
      v.currentTime = Math.max(0, Math.min(time, (v.duration || 14.75) - 0.04));
    });
    $$(".cmp-tile [data-tc]").forEach((el) => (el.textContent = fmt(time)));
    $("#cmpScrub").value = String(time);
    markCue(time);
  }

  const cues = $$("[data-cue]");
  function markCue(time) {
    $("#cmpScrub").style.setProperty("--p", String(time / (compare.leader?.duration || 14.75) * 100));
    const current = cues.filter(b => Number(b.dataset.cue) <= time + 0.001).pop();
    cues.forEach(b => b.setAttribute("aria-pressed", String(b === current)));
  }

  function initCompare() {
    markCue(0);
    cues.forEach(b => b.onclick = () => { cmpPause(); cmpSeek(Number(b.dataset.cue)); });
    const shell = compare.shell;
    if (!shell) return;
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) loadCompare(); else if (compare.playing) cmpPause(); },
      { threshold: 0.15 }
    );
    io.observe(shell);

    $$(".cmp-tile").forEach((tile) => { tile.dataset.cursorLabel = "SCRUB"; });
    $("#cmpPlay").addEventListener("click", () => (compare.playing ? cmpPause() : cmpPlay()));
    $("#cmpScrub").addEventListener("input", (e) => {
      if (!compare.loaded) loadCompare();
      cmpSeek(parseFloat(e.target.value));
    });
    $("#ghostBtn").addEventListener("click", (e) => {
      const on = shell.classList.toggle("is-ghost");
      e.currentTarget.setAttribute("aria-pressed", String(on));
    });

    // Drag to scrub directly on any tile.
    shell.addEventListener("pointerdown", (e) => {
      const tile = e.target.closest(".cmp-tile");
      if (!tile) return;
      if (!compare.loaded) loadCompare();
      cmpPause();
      document.body.classList.add("is-dragging");
      tile.setPointerCapture?.(e.pointerId);
      const move = (ev) => {
        const r = tile.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        const d = compare.leader?.duration || 14.75;
        cmpSeek(frac * d);
      };
      move(e);
      const up = () => {
        document.body.classList.remove("is-dragging");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    });

    // if the tab is hidden, stop playback
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && compare.playing) cmpPause();
    });
  }

  /* ---------------- case copy (dialog, gallery titles) ---------------- */
  let currentCase = -1;

  function caseTitle(c) { return c.title[lang] || c.title.en; }
  function caseTag(c) { return c.tag[lang] || c.tag.en; }
  function caseAsk(c) { return c.ask[lang] || c.ask.en; }
  function caseWatch(c) { return c.watch[lang] || c.watch.en; }

  /* ---------------- paired output gallery ---------------- */
  const galleryGrid = $("#galleryGrid");
  let galleryFilter = "all";
  let galleryPairs = [];
  let galleryVisible = [];
  let galleryCardIO = null;

  function pairDisplayModel(pair) {
    if (pair.kind === "render") return t("gal.authorWorld");
    return (CW.MODELS[pair.model] && CW.MODELS[pair.model].name) || pair.model;
  }

  function pairCondition(pair) {
    if (pair.kind === "render") return t("pair.render");
    if (pair.kind === "author") return t("split.author");
    return t("split.direct");
  }

  function buildPairs() {
    const pairs = [];
    Object.entries(CW.GALLERY_FILMS).forEach(([code, models]) => {
      const c = CW.CASES.find((x) => x.code === code);
      const title = c ? caseTitle(c) : code;
      Object.keys(models).forEach((model) => {
        ["direct", "author"].forEach((kind) => {
          const file = kind === "author" ? "gt-proxy" : "direct";
          pairs.push({
            id: `${code}-${model}-${kind}`,
            code,
            caseTitle: title,
            model,
            kind,
            ...pairLeftMedia(code),
            right: { src: `assets/video/${code}-${file}-${model}.mp4`, poster: `assets/video/${code}-${file}-${model}.jpg` },
            label: t(kind === "author" ? "split.author" : "split.direct"),
            bottom: t("strip.film"),
            trackText: t(kind === "author" ? "gal.trackAuthor" : "gal.trackDirect")
          });
        });
      });
    });
    const c46 = CW.CASES.find((x) => x.code === "UE50-046");
    pairs.push({
      id: "UE50-046-render",
      code: "UE50-046",
      caseTitle: c46 ? caseTitle(c46) : local("Access granted","授权通行"),
      model: "author",
      kind: "render",
      ...pairLeftMedia("UE50-046"),
      right: { src: "assets/video/UE50-046-tex.mp4", poster: "assets/video/UE50-046-tex.jpg" },
      label: t("split.render"),
      bottom: t("strip.render"),
      trackText: t("gal.trackRender")
    });
    return pairs;
  }

  function ensurePairs(force = false) {
    if (force || !galleryPairs.length) galleryPairs = buildPairs();
    return galleryPairs;
  }

  function buildGallery() {
    ensurePairs();
    // Drop the previous cards' decoders before the rebuild (language/filter).
    $$("video", galleryGrid).forEach((v) => {
      v.pause();
      v.removeAttribute("src");
      v.load();
    });
    galleryGrid.innerHTML = "";
    galleryPairs.forEach((pair) => {
      const card = document.createElement("div");
      card.className = "g-card pair-card";
      card.dataset.pairId = pair.id;
      card.dataset.kind = pair.kind;
      card.dataset.cursorLabel = "OPEN";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `${pair.caseTitle} · ${t("pair.white")} / ${pairSplitMeta(pair).label}`);
      card.innerHTML = `<span class="g-split">${splitMarkup(pair, pair.leftLevel)}</span>
        <span class="g-open" aria-hidden="true">↗</span>
        <span class="g-meta"><b>${pair.caseTitle}</b><i>${pairDisplayModel(pair)} · ${pair.kind === "render" ? t("gal.render") : pair.kind === "author" ? t("gal.author") : t("gal.direct")}</i>${lodSwitchMarkup(pair)}</span>`;
      const vids = $$("video", card);
      // Where a level switch exists the film leads, so swapping the left proxy
      // never drags the film's clock; other pairs keep the original direction.
      bindPairSync(hasLod(pair) ? [vids[1], vids[0]] : vids);
      const open = () => {
        const list = galleryVisible.length ? galleryVisible : galleryPairs;
        openPair(pair.id, list);
      };
      card.addEventListener("click", (e) => {
        const btn = e.target instanceof Element ? e.target.closest(".lod-btn") : null;
        if (btn) {
          e.stopPropagation();
          setGalleryLevel(card, btn.dataset.lod);
          return;
        }
        if (e.target instanceof Element && e.target.closest(".lod-switch")) return;
        open();
      });
      card.addEventListener("keydown", (e) => {
        if (e.target !== card) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
      });
      galleryGrid.appendChild(card);
    });
    applyGalleryFilter(galleryFilter);
    if ($("#legacy").open) restorePosters(galleryGrid);
    observeGalleryCards();
    syncGalleryPlayback();
  }

  function carryGalleryLevels() {
    return new Map(galleryPairs.map((p) => [p.id, p.leftLevel]));
  }

  function restoreGalleryLevels(levels) {
    if (!levels || !levels.size) return;
    galleryPairs.forEach((p) => {
      const lv = levels.get(p.id);
      if (lv && pairLods(p)[lv]) p.leftLevel = lv;
    });
  }

  function setGalleryLevel(card, level) {
    const pair = galleryPairs.find((p) => p.id === card.dataset.pairId);
    if (!pair || !pairLods(pair)[level]) return;
    pair.leftLevel = level;
    const left = $(".split-left", card);
    if (!left) return;
    const right = $(".split-right video", card);
    const target = right && right.readyState >= 1 ? right.currentTime : 0;
    const canSeek = target > 0 && right && right.seekable.length > 0 && right.seekable.end(0) >= target - 0.1;
    const shouldPlay = galleryCardShouldPlay(card);
    const lod = lodMedia(pair, level);
    // Only the left proxy changes; restart both when the server cannot seek.
    left.dataset.lod = level;
    left.poster = media(lod.poster);
    left.src = media(lod.src);
    left.load();
    left.addEventListener("loadedmetadata", () => {
      try {
        left.currentTime = canSeek ? target : 0;
        if (right) right.currentTime = canSeek ? target : 0;
      } catch {}
      if (shouldPlay) {
        playQuiet(left);
        if (right) playQuiet(right);
      }
    }, { once: true });
    const lab = $(".split-lab.left", card);
    if (lab) lab.textContent = lodLevelLabel(pair, level);
    updateLodButtons(card, level);
  }

  /* Visibility-driven autoplay: only cards in (or near) the viewport attach and
     play both sides; leaving pauses without rewinding, so they resume in place. */
  function galleryCardShouldPlay(card) {
    return !reduceMotion && !document.hidden && !galleryDialog.open &&
      card.dataset.inview === "1" && !card.classList.contains("is-hidden");
  }

  function syncGalleryCard(card) {
    const vids = $$("video", card);
    if (!galleryCardShouldPlay(card)) {
      vids.forEach((v) => v.pause());
      return;
    }
    vids.forEach((v) => {
      if (v.dataset.src) attach(v);
      playWhenReady(v);
    });
  }

  function syncGalleryPlayback() {
    if (!galleryGrid) return;
    $$(".g-card.pair-card", galleryGrid).forEach(syncGalleryCard);
  }

  function pauseGalleryVideos() {
    if (!galleryGrid) return;
    $$(".g-card video", galleryGrid).forEach((v) => v.pause());
  }

  function observeGalleryCards() {
    if (!galleryGrid) return;
    if (galleryCardIO) galleryCardIO.disconnect();
    if (reduceMotion) { galleryCardIO = null; return; }
    galleryCardIO = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => { e.target.dataset.inview = e.isIntersecting ? "1" : "0"; });
        syncGalleryPlayback();
      },
      { root: null, rootMargin: "40px 0px", threshold: 0.2 }
    );
    $$(".g-card.pair-card", galleryGrid).forEach((card) => galleryCardIO.observe(card));
  }

  function attachPoster(video) {
    if (video.dataset.preview && !video.hasAttribute("poster")) {
      video.poster = video.dataset.preview;
    }
    delete video.dataset.preview;
  }

  function restorePosters(container) {
    $$("video[data-preview]", container).forEach(attachPoster);
  }

  function initGalleryVisibility() {
    // The comparison archive starts collapsed. Its posters load on expansion.
    const archive = $("#legacy");
    archive.addEventListener("toggle", () => {
      if (archive.open) restorePosters(archive);
      else pauseGalleryVideos();
    });
    const previews = new IntersectionObserver((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        restorePosters(target);
        observer.unobserve(target);
      }
    }, { rootMargin: "650px 0px" });
    for (const id of ["#film", "#pipeline", "#compare"]) {
      previews.observe($(id));
    }
    document.addEventListener("visibilitychange", syncGalleryPlayback);
  }

  let galleryScene = "", expanded = new URLSearchParams(location.search).has("static");

  function applyGalleryFilter(f) {
    galleryFilter = f;
    const pool = galleryPairs.filter(p => !galleryScene || p.code === galleryScene);
    const overview = !galleryScene && f === "all";
    const seen = new Set();
    const picks = new Set(pool.filter(p => {
      if (p.kind === "direct" || seen.has(p.code)) return false;
      seen.add(p.code);
      return true;
    }));
    galleryVisible = pool.filter(p => overview ? expanded || picks.has(p) : f === "all" || p.kind === f);
    const highlights = $("#highlights");
    highlights.hidden = !!galleryScene;
    highlights.setAttribute("aria-pressed", String(overview && !expanded));
    $(".f-count", highlights).textContent = String(picks.size);
    const more = $("#expandPairs");
    more.hidden = !overview;
    more.setAttribute("aria-expanded",String(expanded));
    more.textContent = expanded ? local("Show highlights  −","收起  −") :
      local(`View all ${pool.length} pairs  +`,`查看全部 ${pool.length} 组  +`);
    $$("[data-scene]", $("#gallery")).forEach(b =>
      b.setAttribute("aria-pressed", String(b.dataset.scene === galleryScene)));
    $$("[data-gfilter]").forEach(b => {
      const kind = b.dataset.gfilter;
      const n = pool.filter(p => kind === "all" || p.kind === kind).length;
      $(".f-count", b).textContent = String(n);
      b.disabled = n === 0;
      const selected = kind === f && (!overview || expanded);
      b.classList.toggle("is-active", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
    const ids = new Set(galleryVisible.map(p => p.id));
    $$(".g-card", galleryGrid).forEach(card => {
      const show = ids.has(card.dataset.pairId);
      card.classList.toggle("is-hidden", !show);
      if (!show) {
        card.dataset.inview = "0";
        $$("video", card).forEach(v => v.pause());
      }
    });
  }

  function initGalleryFilters() {
    const refresh = f => {
      applyGalleryFilter(f);
      observeGalleryCards();
      syncGalleryPlayback();
    };
    $$("[data-gfilter]").forEach(b => b.onclick = () => {
      expanded = true;
      refresh(b.dataset.gfilter);
    });
    $$("[data-scene]", $("#gallery")).forEach(b => b.onclick = () => {
      galleryScene = galleryScene === b.dataset.scene ? "" : b.dataset.scene;
      expanded = false;
      refresh("all");
    });
    $("#highlights").onclick = () => { expanded = false; refresh("all"); };
    $("#expandPairs").onclick = () => {
      expanded = !expanded;
      refresh("all");
      if (!expanded) $("#gallery").scrollIntoView();
    };
  }

  const galleryDialog = $("#galleryDialog");
  const gdWhite = $("#gdWhite");
  const gdFilm = $("#gdFilm");
  const gdLod = $("#gdLod");
  const gdWhiteLab = $("#gdWhiteLab");
  const pairStage = $("#pairStage");
  const pairDivider = $("#pairDivider");
  const pairState = { list: [], index: 0, pair: null, split: 50, playing: false, raf: 0, level: "fine" };

  function pairClock(s) {
    const v = Math.max(0, s || 0);
    const m = Math.floor(v / 60);
    return `${m}:${(v % 60).toFixed(1).padStart(4, "0")}`;
  }

  function setPairSplit(pct) {
    const value = Math.max(2, Math.min(98, Number.isFinite(pct) ? pct : 50));
    pairState.split = value;
    const rounded = Math.round(value);
    pairStage.style.setProperty("--split", `${value}%`);
    pairDivider.setAttribute("aria-valuenow", String(rounded));
    $("#pairPct").textContent = `${rounded} / ${100 - rounded}`;
    $("#gdSplit").textContent = `${rounded} / ${100 - rounded}`;
  }

  function updatePairTime() {
    const lead = gdWhite;
    const total = lead.duration || gdFilm.duration || 0;
    $("#gdDur").textContent = `${pairClock(lead.currentTime)} / ${pairClock(total)}`;
    if (total) $("#gdDurValue").textContent = `${total.toFixed(1)} s`;
  }

  function tickPair() {
    if (!pairState.playing) return;
    if (gdWhite.readyState >= 1 && gdFilm.readyState >= 1) {
      const drift = gdFilm.currentTime - gdWhite.currentTime;
      if (Math.abs(drift) > 0.1) gdFilm.currentTime = gdWhite.currentTime;
    }
    updatePairTime();
    pairState.raf = requestAnimationFrame(tickPair);
  }

  function pairPlay() {
    if (!pairState.pair) return;
    pairState.playing = true;
    $("#gdPlay").classList.add("is-playing");
    $("#gdPlay").setAttribute("aria-label", lang === "zh" ? "暂停" : "Pause");
    playQuiet(gdWhite);
    playQuiet(gdFilm);
    cancelAnimationFrame(pairState.raf);
    pairState.raf = requestAnimationFrame(tickPair);
  }

  function pairPause() {
    pairState.playing = false;
    cancelAnimationFrame(pairState.raf);
    $("#gdPlay").classList.remove("is-playing");
    $("#gdPlay").setAttribute("aria-label", lang === "zh" ? "播放" : "Play");
    gdWhite.pause();
    gdFilm.pause();
  }

  function setPairLevel(level) {
    const pair = pairState.pair;
    if (!pair || !pairLods(pair)[level] || pairState.level === level) return;
    const wasPlaying = pairState.playing;
    const target = gdFilm.readyState >= 1 ? gdFilm.currentTime : gdWhite.currentTime;
    const canSeek = target > 0 && gdFilm.seekable.length > 0 && gdFilm.seekable.end(0) >= target - 0.1;
    const lod = lodMedia(pair, level);
    pairState.level = level;
    gdWhite.poster = media(lod.poster);
    gdWhite.src = media(lod.src);
    gdWhite.load();
    gdWhite.addEventListener("loadedmetadata", () => {
      try {
        gdWhite.currentTime = canSeek ? target : 0;
        gdFilm.currentTime = canSeek ? target : 0;
      } catch {}
      if (wasPlaying) pairPlay();
      else updatePairTime();
    }, { once: true });
    updateLodButtons(gdLod, level);
    if (gdWhiteLab) gdWhiteLab.textContent = hasLod(pair) ? t(`lod.${level}`) : t("pair.white");
  }

  function fillPair(pair) {
    if (!pair) return;
    pairState.pair = pair;
    pairState.level = "fine";
    $("#gdHeadCode").textContent = pair.caseTitle;
    $("#gdCode").textContent = local("Film comparison", "成片对比");
    $("#gdTitle").textContent = pair.caseTitle;
    $("#gdCase").textContent = `${pairDisplayModel(pair)} · ${pairCondition(pair)}`;
    $("#gdRightLab").textContent = pair.kind === "render" ? t("pair.render") : t("pair.film");
    $("#gdTrack").textContent = pair.trackText;
    $("#gdModel").textContent = pairDisplayModel(pair);
    $("#gdDur").textContent = "0:00.0 / 0:00.0";
    $("#gdDurValue").textContent = "—";
    $("#gdCount").textContent = `${pairState.index + 1} / ${pairState.list.length}`;
    gdLod.hidden = !hasLod(pair);
    gdLod.setAttribute("aria-label", t("lod.label"));
    $$(".lod-btn", gdLod).forEach((b) => {
      const title = t(`lod.${b.dataset.lod}Title`);
      b.title = title;
      b.setAttribute("aria-label", title);
    });
    updateLodButtons(gdLod, "fine");
    if (gdWhiteLab) gdWhiteLab.textContent = hasLod(pair) ? t("lod.fine") : t("pair.white");
    const left = lodMedia(pair, "fine");
    gdWhite.poster = media(left.poster);
    gdFilm.poster = media(pair.right.poster);
    gdWhite.src = media(left.src);
    gdFilm.src = media(pair.right.src);
    gdWhite.load();
    gdFilm.load();
    setPairSplit(50);
    pairState.playing = false;
    cancelAnimationFrame(pairState.raf);
    $("#gdPlay").classList.remove("is-playing");
    if (!reduceMotion) {
      playWhenReady(gdWhite);
      playWhenReady(gdFilm);
      pairPlay();
    }
  }

  function openPair(id, list) {
    const source = list && list.length ? list : galleryPairs;
    let index = source.findIndex((p) => p.id === id);
    pairState.list = source.slice();
    if (index < 0) {
      pairState.list = galleryPairs.slice();
      index = pairState.list.findIndex((p) => p.id === id);
    }
    pairState.index = index >= 0 ? index : 0;
    if (!galleryDialog.open) galleryDialog.showModal();
    document.body.style.overflow = "hidden";
    pauseGalleryVideos();
    fillPair(pairState.list[pairState.index]);
  }

  function stepPair(delta) {
    if (!pairState.list.length) return;
    pairState.index = (pairState.index + delta + pairState.list.length) % pairState.list.length;
    fillPair(pairState.list[pairState.index]);
  }

  function initPairDialog() {
    $("#gdClose").addEventListener("click", () => galleryDialog.close());
    $("#gdPlay").addEventListener("click", () => (pairState.playing ? pairPause() : pairPlay()));
    $$(".lod-btn", gdLod).forEach((b) => b.addEventListener("click", () => setPairLevel(b.dataset.lod)));
    $("#gdPrev").addEventListener("click", () => stepPair(-1));
    $("#gdNext").addEventListener("click", () => stepPair(1));
    $("#gdRead").addEventListener("click", () => {
      const pair = pairState.pair;
      if (!pair) return;
      const idx = CW.CASES.findIndex((c) => c.code === pair.code);
      galleryDialog.close();
      if (idx >= 0) setTimeout(() => openCase(idx), 60);
    });

    gdWhite.addEventListener("timeupdate", updatePairTime);
    gdWhite.addEventListener("loadedmetadata", updatePairTime);
    gdFilm.addEventListener("loadedmetadata", updatePairTime);
    gdWhite.addEventListener("play", () => {
      pairState.playing = true;
      $("#gdPlay").classList.add("is-playing");
      cancelAnimationFrame(pairState.raf);
      pairState.raf = requestAnimationFrame(tickPair);
    });
    gdWhite.addEventListener("pause", () => {
      if (!gdWhite.paused) return;
      pairState.playing = false;
      cancelAnimationFrame(pairState.raf);
      $("#gdPlay").classList.remove("is-playing");
    });

    pairDivider.tabIndex = 0;
    pairDivider.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Home") setPairSplit(2);
      else if (e.key === "End") setPairSplit(98);
      else setPairSplit(pairState.split + (e.key === "ArrowRight" ? 2 : -2));
    });

    let dragging = false;
    const splitFrom = (e) => {
      const r = pairStage.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * 100;
    };
    pairStage.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      pairStage.classList.add("is-dragging");
      setPairSplit(splitFrom(e));
      try { pairStage.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    pairStage.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      setPairSplit(splitFrom(e));
    });
    const endDrag = () => {
      dragging = false;
      pairStage.classList.remove("is-dragging");
    };
    pairStage.addEventListener("pointerup", endDrag);
    pairStage.addEventListener("pointercancel", endDrag);
    window.addEventListener("pointerup", endDrag);

    galleryDialog.addEventListener("close", () => {
      pairPause();
      pairState.pair = null;
      gdWhite.removeAttribute("src");
      gdFilm.removeAttribute("src");
      gdWhite.load();
      gdFilm.load();
      if (!dialog.open) document.body.style.overflow = "";
      syncGalleryPlayback();
    });
    galleryDialog.addEventListener("keydown", (e) => {
      if (e.target.closest("#pairDivider")) return;
      if (e.target.closest(".lod-switch")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); stepPair(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); stepPair(1); }
    });
    galleryDialog.addEventListener("click", (e) => { if (e.target === galleryDialog) galleryDialog.close(); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && pairState.playing) pairPause();
    });
  }

  /* ---------------- dialog ---------------- */
  const dialog = $("#caseDialog");
  const dlgVideo = $("#dlgVideo");
  const dlgImage = $("#dlgImage");
  const dlgMedia = $(".dlg-media");
  let dlgTab = "ref";
  let dlgLastFocus = null;

  function setDlgTab(tab) {
    dlgTab = tab;
    $$(".dlg-tab").forEach((b) => b.classList.toggle("is-active", b.dataset.src === tab));
    const c = CW.CASES[currentCase];
    if (!c) return;
    const labels = { ref: t("dlg.ref"), ue: t("dlg.ue"), white: t("dlg.white"), tex: t("dlg.tex") };
    $("#dlgMediaLabel").textContent = labels[tab] || tab;
    $("#dlgMediaCode").textContent = caseTitle(c);
    $("#dlgProv").textContent = tab === "ref" ? t("dlg.provRef") : t("dlg.provMedia");
    dlgMedia.classList.toggle("is-img", tab === "ref");
    if (tab === "ref") {
      dlgImage.src = media(`assets/img/ref-${c.code}.jpg`);
      dlgImage.alt = caseTitle(c) + local(" · reference frame", " · 参考帧");
      dlgVideo.pause();
    } else {
      const map = { ue: "ue", white: "white", tex: "tex" };
      const kind = map[tab];
      dlgVideo.src = media(`assets/video/${c.code}-${kind}.mp4`);
      dlgVideo.poster = `assets/video/${c.code}-${kind}.jpg`;
      dlgVideo.muted = true;
      dlgVideo.load();
      playWhenReady(dlgVideo);
    }
  }

  function fillCase(i) {
    const c = CW.CASES[i];
    currentCase = i;
    $("#dlgCode").textContent = local("Scene brief", "场景说明");
    $("#dlgTitle").textContent = caseTitle(c);
    $("#dlgTag").textContent = caseTag(c);
    $("#dlgAsk").textContent = caseAsk(c);
    $("#dlgOriginal").textContent = c.ask.zh;
    const list = $("#dlgWatch");
    list.innerHTML = "";
    caseWatch(c).forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      list.appendChild(li);
    });
    $("#dlgCount").textContent = `${i + 1} / ${CW.CASES.length}`;
    setDlgTab("ue");
  }

  function openCase(i) {
    dlgLastFocus = document.activeElement;
    if (!dialog.open) dialog.showModal();
    document.body.style.overflow = "hidden";
    pauseGalleryVideos();
    fillCase(i);
  }

  function closeCase() {
    dialog.close();
  }

  function initDialog() {
    $$(".dlg-tab").forEach((b) => b.addEventListener("click", () => setDlgTab(b.dataset.src)));
    const dlgPlay = $("#dlgPlay");
    dlgPlay.addEventListener("click", () => {
      if (dlgVideo.paused) playQuiet(dlgVideo); else dlgVideo.pause();
    });
    dlgVideo.addEventListener("play", () => dlgPlay.classList.add("is-playing"));
    dlgVideo.addEventListener("pause", () => dlgPlay.classList.remove("is-playing"));
    $("#dlgClose").addEventListener("click", closeCase);
    $("#dlgPrev").addEventListener("click", () => fillCase((currentCase - 1 + CW.CASES.length) % CW.CASES.length));
    $("#dlgNext").addEventListener("click", () => fillCase((currentCase + 1) % CW.CASES.length));
    dialog.addEventListener("close", () => {
      document.body.style.overflow = "";
      dlgVideo.pause();
      dlgVideo.removeAttribute("src");
      dlgVideo.load();
      dlgLastFocus?.focus?.();
      syncGalleryPlayback();
    });
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); fillCase((currentCase - 1 + CW.CASES.length) % CW.CASES.length); }
      if (e.key === "ArrowRight") { e.preventDefault(); fillCase((currentCase + 1) % CW.CASES.length); }
    });
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) closeCase();
    });
  }

  /* ---------------- lightbox ---------------- */
  function initGate() {
    const box = $("#gateCase");
    const controls = $$(".gate-clock button", box);
    const images = $$("img[data-stream]", box);
    let current = box.dataset.frame;
    function describe() {
      for (const img of images) {
        const group = img.closest(".gate-arm").querySelector("b").textContent;
        img.alt = [group, img.nextElementSibling.textContent, controls.find(b => b.dataset.frame === current).textContent].join(" · ");
      }
    }
    describe();
    new MutationObserver(describe).observe(document.documentElement, {attributes:true, attributeFilter:["lang"]});
    let request = 0;
    for (const button of controls) button.onclick = async () => {
      const frame = button.dataset.frame;
      const token = ++request;
      const urls = images.map(img => "assets/paper/gate/" + img.dataset.stream + "-" + frame + ".png");
      // Commit the four views together, including when a second seek overtakes the first.
      const fresh = urls.map(src => Object.assign(new Image(), {src}));
      await Promise.all(fresh.map(img => img.decode().catch(()=>{})));
      if (token !== request || fresh.some(img=> !img.naturalWidth)) return;
      current = box.dataset.frame = frame;
      images.forEach((img, i) => img.src = urls[i]);
      controls.forEach(b => b.setAttribute("aria-pressed", String(b === button)));
      $$("[data-at]",box).forEach(el => el.hidden = el.dataset.at !== frame);
      describe();
    };
  }

  function initLightbox() {
    const lb = $("#lightbox");
    $$("[data-zoom]").forEach((plate) => {
      const img = plate.querySelector("img");
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); img.click(); }
      });
      img.addEventListener("click", () => {
        $("#lbImg").src = img.src;
        $("#lbImg").alt = img.alt;
        lb.showModal();
      });
    });
    $("#lbClose").addEventListener("click", () => lb.close());
    lb.addEventListener("click", (e) => { if (e.target === lb) lb.close(); });
  }

  /* ---------------- process dots ---------------- */
  function seeded(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function buildDots() {
    const field = $("#dotField");
    const total = 77, bad = 30, other = 1;
    const rnd = seeded(20261208);
    const idx = shuffle(Array.from({ length: total }, (_, i) => i), rnd);
    const badSet = new Set(idx.slice(0, bad));
    const otherSet = new Set(idx.slice(bad, bad + other));
    field.innerHTML = "";
    for (let i = 0; i < total; i++) {
      const d = document.createElement("span");
      d.className = "dot";
      d.dataset.type = badSet.has(i) ? "bad" : otherSet.has(i) ? "other" : "pass";
      field.appendChild(d);
    }
  }

  function initDots() {
    buildDots();
    const field = $("#dotField");
    const dots = $$(".dot", field);
    const tip = $("#dotTip");
    const buttons = $$("[data-subset]");
    buttons.forEach(btn => btn.onclick = () => {
      const filter = btn.getAttribute("aria-pressed") === "true" ? "" : btn.dataset.subset;
      buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.subset === filter)));
      dots.forEach(d => d.classList.toggle("dim", !!filter && d.dataset.type !== filter));
    });
    let started = false;

    const finish = () => {
      $("#dotCount").textContent = String(dots.length);
      dots.forEach((d) => {
        if (d.dataset.type === "bad") d.classList.add("bad");
        else if (d.dataset.type === "other") d.classList.add("other");
        else d.classList.add("on");
      });
    };

    if (document.documentElement.classList.contains("is-static")) {
      finish();
      started = true;
    }

    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || started) return;
        started = true;
        io.disconnect();
        const counter = $("#dotCount");
        const duration = reduceMotion ? 0 : 1500;
        const t0 = performance.now();
        const tick = (now) => {
          const p = duration ? Math.min(1, (now - t0) / duration) : 1;
          counter.textContent = String(Math.round(dots.length * (1 - Math.pow(1 - p, 3))));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);

        dots.forEach((d, i) => {
          const delay = reduceMotion ? 0 : 8 * i;
          setTimeout(() => {
            if (d.dataset.type === "bad") d.classList.add("bad");
            else if (d.dataset.type === "other") d.classList.add("other");
            else d.classList.add("on");
          }, delay);
        });
      },
      { threshold: 0.35 }
    );
    io.observe(field);

    field.addEventListener("mousemove", (e) => {
      const d = e.target.closest(".dot");
      if (!d || d.classList.contains("dim") || d.dataset.type !== "bad") { tip.classList.remove("is-on"); return; }
      tip.textContent = t("dot.tip");
      tip.style.left = `${e.clientX}px`;
      tip.style.top = `${e.clientY}px`;
      tip.classList.add("is-on");
    });
    field.addEventListener("mouseleave", () => tip.classList.remove("is-on"));
  }

  /* ---------------- attribution ---------------- */
  const attrDetail = {
    retained: "attr.dRetained",
    lost: "attr.dLost",
    copied: "attr.dCopied",
    repaired: "attr.dRepaired"
  };
  let attrCell = "retained";

  function updateAttr(cell) {
    attrCell = cell;
    $$(".matrix [data-cell]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.cell === cell);
      b.setAttribute("aria-pressed", String(b.dataset.cell === cell));
    });
    $("#cellDetail").innerHTML = `<p>${t(attrDetail[cell])}</p>`;
  }

  function initAttr() {
    $$(".matrix [data-cell]").forEach((b) => b.addEventListener("click", () => updateAttr(b.dataset.cell)));
  }

  /* ---------------- copy citation ---------------- */
  function initCopy(btn, entry) {
    let timer;
    btn.addEventListener("click", async () => {
      clearTimeout(timer);
      btn.classList.remove("is-copied");
      try {
        await navigator.clipboard.writeText(entry.textContent);
      } catch {
        // Leave the entry selected for manual copying if clipboard access is blocked.
        const range = document.createRange();
        range.selectNodeContents(entry);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        try {
          if (!document.execCommand("copy")) return;
        } catch { return; }
        selection.removeAllRanges();
      }
      btn.classList.add("is-copied");
      timer = setTimeout(() => btn.classList.remove("is-copied"), 1800);
    });
  }

  /* ---------------- cursor ---------------- */
  function initCursor() {
    if (window.matchMedia("(pointer: coarse)").matches || reduceMotion) return;
    const cur = $(".cursor");
    const dot = $(".cursor-dot");
    const ring = $(".cursor-ring");
    const label = $("#cursorLabel");
    let mx = -100, my = -100, rx = -100, ry = -100, idle = 0, shown = false;
    window.addEventListener("mousemove", (e) => {
      mx = e.clientX; my = e.clientY;
      if (!shown) { cur.classList.add("is-on"); shown = true; }
      dot.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`;
      const el = document.elementFromPoint(mx, my);
      cur.classList.toggle("is-hover", !!el?.closest("a, button, .film-card, .g-card, [data-cursor]"));
      cur.classList.toggle("is-drag", !!el?.closest(".cmp-tile, .pair-stage"));
      const labelled = el?.closest("[data-cursor-label]");
      cur.classList.toggle("is-labelled", !!labelled);
      if (labelled && label) {
        label.textContent = labelled.dataset.cursorLabel;
        label.style.transform = `translate(${mx + 20}px, ${my + 16}px)`;
      }
      clearTimeout(idle);
      idle = setTimeout(() => { cur.classList.remove("is-on"); shown = false; }, 1600);
    }, { passive: true });
    const lerp = () => {
      rx += (mx - rx) * 0.14;
      ry += (my - ry) * 0.14;
      ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
      requestAnimationFrame(lerp);
    };
    lerp();
  }

  /* ---------------- dynamic re-render on language change ---------------- */
  function renderDynamic() {
    setStage(currentStage);
    const levels = carryGalleryLevels();
    ensurePairs(true);
    restoreGalleryLevels(levels);
    buildGallery();
    buildRail();
    updateChrome();
    updateAttr(attrCell);
    window.renderPaperResults(lang);
    if (galleryDialog.open && pairState.pair) {
      const ids = pairState.list.map((p) => p.id);
      const currentId = pairState.pair.id;
      pairState.list = ids.map((id) => galleryPairs.find((p) => p.id === id)).filter(Boolean);
      let idx = pairState.list.findIndex((p) => p.id === currentId);
      if (idx < 0) {
        pairState.list = galleryVisible.length ? galleryVisible.slice() : galleryPairs.slice();
        idx = 0;
      }
      pairState.index = idx;
      fillPair(pairState.list[pairState.index]);
    } else if (galleryDialog.open) {
      pairState.list = galleryVisible.length ? galleryVisible.slice() : galleryPairs.slice();
      pairState.index = 0;
      fillPair(pairState.list[0]);
    }
    if (dialog.open && currentCase >= 0) {
      const keep = dlgTab;
      fillCase(currentCase);
      setDlgTab(keep);
    }
  }

  function updateThemeLabel() {
    const btn = $("#themeSwitch");
    const dark = document.documentElement.dataset.theme === "dark";
    btn.title = dark ? local("Switch to light mode", "切换到浅色模式") : local("Switch to dark mode", "切换到深色模式");
    btn.setAttribute("aria-label", btn.title);
  }

  function initTheme() {
    const btn = $("#themeSwitch");
    const meta = $("#themeColor");
    if (!btn) return;
    const apply = (theme, persist) => {
      document.documentElement.dataset.theme = theme;
      if (persist) {
        try { localStorage.setItem("cwbench-theme", theme); } catch {}
        const url = new URL(location.href);
        if (url.protocol !== "file:" && url.searchParams.has("theme")) {
          url.searchParams.set("theme", theme);
          history.replaceState(history.state, "", url);
        }
      }
      if (meta) meta.setAttribute("content", theme === "light" ? "#f7fbff" : "#080f22");
      const isLight = theme === "light";
      btn.setAttribute("aria-pressed", String(isLight));
      updateThemeLabel();
    };
    apply(document.documentElement.dataset.theme === "light" ? "light" : "dark", false);
    btn.addEventListener("click", () => {
      apply(document.documentElement.dataset.theme === "light" ? "dark" : "light", true);
    });
  }

  /* ---------------- boot ---------------- */
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const intro = $("#intro");
    try {
      if (reduceMotion || sessionStorage.getItem("cw-intro")) {
        intro?.remove();
      } else {
        sessionStorage.setItem("cw-intro", "1");
        setTimeout(() => intro?.classList.add("is-done"), 700);
        setTimeout(() => intro?.remove(), 1600);
      }
    } catch {
      intro?.remove();
    }
    if (new URLSearchParams(location.search).has("static")) {
      document.documentElement.classList.add("is-static");
    }
    const paramLang = new URLSearchParams(location.search).get("lang");
    if (paramLang === "zh" || paramLang === "en") lang = paramLang;
    cacheEnglish();
    applyLanguage(lang, false);



    initSplitDrag();
    buildRail();
    initScroll();
    initSpotlight();
    initReveal();
    initStages();
    initReview();
    initDiagrams();
    setStage(0);
    initCompare();
    buildGallery();
    initGalleryFilters();
    initGalleryVisibility();
    initPairDialog();
    initDialog();
    initGate();
    initLightbox();
    initDots();
    initAttr();
    window.renderPaperResults(lang);
    initCopy($("#copyCite"), $("#bibtex"));
    $("#paperBib").textContent = $("#bibtex").textContent;
    initCopy($("#copyPaper"), $("#paperBib"));

    updateAttr("retained");

    const burger = $("#navBurger");
    const navLinks = $("#navLinks");
    if (burger && navLinks) {
      burger.addEventListener("click", () => {
        const open = navLinks.classList.toggle("is-open");
        burger.setAttribute("aria-expanded", String(open));
      });
      $$("#navLinks a, #seriesLinks a").forEach((a) => a.addEventListener("click", () => {
        navLinks.classList.remove("is-open");
        burger.setAttribute("aria-expanded", "false");
      }));
    }
    const ls = $("#langSwitch");
    ls.addEventListener("click", () => applyLanguage(lang === "en" ? "zh" : "en"));

    const target = new URLSearchParams(location.search).get("scroll") || location.hash.slice(1);
    if (target) {
      const el = document.getElementById(target);
      const parent = el?.closest("details");
      if (parent) parent.open = true;
      if (el) {
        el.scrollIntoView({behavior:"instant",block:"start"});
      }
    }

    const only = new URLSearchParams(location.search).get("only");
    if (only) {
      $$("main > section").forEach((sec) => {
        if (sec.id !== only) sec.style.display = "none";
      });
      document.body.style.paddingTop = "68px";
    }

    const openKey = new URLSearchParams(location.search).get("open");
    if (openKey) {
      const pair = galleryPairs.find((p) => p.right.src.includes(openKey) || p.left.src.includes(openKey));
      if (pair) setTimeout(() => openPair(pair.id, galleryPairs), 200);
    }
  });
})();
