const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/* --------------------------------------------------------------------------
   Copy-to-clipboard
   -------------------------------------------------------------------------- */

function legacyCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.width = "1px";
  textarea.style.height = "1px";
  textarea.style.padding = "0";
  textarea.style.border = "0";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.focus({ preventScroll: true });
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (error) {
    ok = false;
  }
  textarea.remove();
  return ok;
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      /* fall through to legacy path */
    }
  }
  return legacyCopy(text);
}

function setupCopy() {
  const toast = $("[data-toast]");
  let toastTimer = 0;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2200);
  }

  $$("[data-copy-target]").forEach((button) => {
    const label = $("[data-copy-label]", button);
    const reset = () => {
      if (label) label.textContent = "Copy";
      button.classList.remove("is-copied");
    };
    let resetTimer = 0;

    button.addEventListener("click", async () => {
      const target = document.getElementById(button.dataset.copyTarget);
      if (!target) return;
      const text = target.innerText.replace(/\s+$/g, "");
      const ok = await copyText(text);
      if (ok) {
        if (label) label.textContent = "Copied";
        button.classList.add("is-copied");
        showToast("Copied to clipboard");
        window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(reset, 1800);
      } else {
        showToast("Copy failed — select the command manually");
      }
    });
  });
}

/* --------------------------------------------------------------------------
   Header, mobile nav, scroll progress, reveal
   -------------------------------------------------------------------------- */

function setupChrome() {
  const header = $("[data-header]");
  const nav = $("#site-nav");
  const toggle = $("[data-nav-toggle]");

  const progress = document.createElement("div");
  progress.className = "scroll-progress";
  progress.setAttribute("aria-hidden", "true");
  document.body.prepend(progress);

  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    if (header) header.classList.toggle("is-scrolled", y > 24);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    progress.style.transform = `scaleX(${ratio})`;
  };
  const requestUpdate = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  };
  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", requestUpdate, { passive: true });
  update();

  if (nav && toggle) {
    const setOpen = (open) => {
      nav.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    };
    toggle.addEventListener("click", () => {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    $$("a", nav).forEach((link) => link.addEventListener("click", () => setOpen(false)));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  const year = $("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduceMotion && "IntersectionObserver" in window) {
    const targets = $$(".section-head, .section-intro, .pipeline-step, .tool-card, .metric-card, .proof-panel, .scope-note, .install-intro, .install-panel, .demo-media, .demo-copy, .cta-inner, .profile-panel, .mode-panel");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    targets.forEach((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) return;
      element.classList.add("reveal-init");
      observer.observe(element);
    });
  }
}

/* --------------------------------------------------------------------------
   Install tabs
   -------------------------------------------------------------------------- */

function setupTabs() {
  const tabs = $$("[data-install-tab]");
  const panels = $$("[data-install-panel]");
  if (!tabs.length || !panels.length) return;

  function activate(name, focus = false) {
    tabs.forEach((tab) => {
      const selected = tab.dataset.installTab === name;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    });
    panels.forEach((panel) => {
      const selected = panel.dataset.installPanel === name;
      panel.hidden = !selected;
    });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(tab.dataset.installTab));
    tab.addEventListener("keydown", (event) => {
      let next = null;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      if (next === null) return;
      event.preventDefault();
      activate(tabs[next].dataset.installTab, true);
    });
  });
}

/* --------------------------------------------------------------------------
   Tool catalog filter
   -------------------------------------------------------------------------- */

function setupToolFilter() {
  const buttons = $$("[data-tool-filter]");
  const cards = $$("[data-tool-category]");
  const status = $("[data-filter-status]");
  if (!buttons.length || !cards.length) return;

  const labels = {
    all: "reader tools",
    orient: "orientation tools",
    analyze: "analysis tools",
    read: "evidence-reading tools",
    deep: "deep-dive tools",
    report: "reporting tools",
  };

  function apply(filter) {
    let shown = 0;
    cards.forEach((card) => {
      const match = filter === "all" || card.dataset.toolCategory === filter;
      card.hidden = !match;
      if (match) {
        shown += 1;
        if (card.classList.contains("is-visible") || card.classList.contains("reveal-init")) {
          card.classList.remove("reveal-init");
          card.classList.add("is-visible");
        }
      }
    });
    buttons.forEach((button) => {
      const active = button.dataset.toolFilter === filter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (status) {
      const noun = labels[filter] || "tools";
      status.textContent = filter === "all" ? `Showing all ${shown} ${noun}` : `Showing ${shown} ${noun}`;
    }
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => apply(button.dataset.toolFilter));
  });
}

/* --------------------------------------------------------------------------
   Demo video overlay
   -------------------------------------------------------------------------- */

function setupVideo() {
  const video = $("#demo-video");
  const button = $("[data-video-play]");
  if (!video || !button) return;

  button.addEventListener("click", () => {
    button.classList.add("is-hidden");
    video.setAttribute("controls", "");
    const attempt = video.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => {
        button.classList.remove("is-hidden");
      });
    }
  });

  video.addEventListener("ended", () => {
    button.classList.remove("is-hidden");
  });

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting && !video.paused) {
          video.pause();
          button.classList.remove("is-hidden");
        }
      });
    },
    { threshold: 0.15 },
  );
  io.observe(video);
}

/* --------------------------------------------------------------------------
   3D hero scene
   -------------------------------------------------------------------------- */

const SCENE_MODES = {
  overview: {
    kicker: "OVERVIEW · BOUNDED STATIC PIPELINE",
    copy: "An APK is admitted, hashed and passed to REA. Nexrea keeps the evidence, bounds the output and never executes the file.",
    meta: "ev_<64 hex> · upstream provenance · 24,000 char inline budget",
  },
  layers: {
    kicker: "LAYERS · MANIFEST → EVIDENCE → REPORT",
    copy: "Each layer projects only what was inspected: manifest facts, paged components, signing structure, findings and the provenance graph — with coverage and limits attached.",
    meta: "quick: 250 components · deep: 1,000 components · explicit truncation",
  },
  provenance: {
    kicker: "PROVENANCE · EVERY FACT HAS A SOURCE",
    copy: "Projected facts keep the upstream Evidence ID, producing tool, subject digest, recorded locations and limitations. Unresolved references are reported, never hidden.",
    meta: "fact / derivation / hypothesis / unknown · integrity checked",
  },
};

function setupScene() {
  const root = $("[data-scene-root]");
  const canvas = $("#nexrea-scene");
  const fallbackNote = $("[data-fallback-note]");
  if (!root || !canvas) return;

  const kicker = $("[data-scene-kicker]", root);
  const copy = $("[data-scene-copy]", root);
  const meta = $("[data-scene-meta]", root);
  const modeButtons = $$("[data-scene-mode]", root);
  const pauseButton = $("[data-scene-pause]", root);
  const pauseLabel = $("[data-pause-label]", root);
  const pauseIcon = $("[data-pause-icon]", root);
  const replayButton = $("[data-scene-replay]", root);

  function fail(message) {
    root.classList.remove("is-live");
    root.classList.add("is-fallback-only");
    if (fallbackNote) fallbackNote.textContent = message;
  }

  function setModeUI(mode) {
    const config = SCENE_MODES[mode] || SCENE_MODES.overview;
    if (kicker) kicker.textContent = config.kicker;
    if (copy) copy.textContent = config.copy;
    if (meta) meta.textContent = config.meta;
    modeButtons.forEach((button) => {
      const active = button.dataset.sceneMode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  let scene = null;
  let currentMode = "overview";

  modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      currentMode = button.dataset.sceneMode;
      setModeUI(currentMode);
      if (scene) scene.setMode(currentMode);
    });
  });

  const setPausedUI = (paused) => {
    if (!pauseButton) return;
    pauseButton.setAttribute("aria-pressed", String(paused));
    if (pauseLabel) pauseLabel.textContent = paused ? "Resume 3D" : "Pause 3D";
    if (pauseIcon) {
      pauseIcon.innerHTML = paused
        ? '<path d="M4.6 2.6 12.4 8l-7.8 5.4V2.6Z"/>'
        : '<rect x="3.4" y="2.8" width="3" height="10.4" rx="1"/><rect x="9.6" y="2.8" width="3" height="10.4" rx="1"/>';
    }
  };

  const start = async () => {
    try {
      if (typeof WebGLRenderingContext === "undefined") {
        fail("WebGL is unavailable — showing the still frame.");
        return;
      }
      const { createNexreaScene } = await import("./scene.js");
      scene = createNexreaScene({
        canvas,
        container: root,
        fallbackNote,
        onReady: ({ reducedMotion, lowPower }) => {
          root.classList.add("is-live");
          root.classList.remove("is-fallback-only");
          if (fallbackNote) {
            fallbackNote.textContent = reducedMotion
              ? "Reduced motion — still frame of the 3D scene."
              : lowPower
                ? "Lightweight render mode."
                : "Drag to orbit the evidence artifact.";
          }
          if (reducedMotion && pauseButton) {
            pauseButton.disabled = true;
            pauseButton.setAttribute("aria-label", "Animation disabled by reduced-motion preference");
          }
          if (scene) scene.setMode(currentMode);
        },
        onPauseChange: setPausedUI,
        onError: () => {
          fail("3D could not start on this device — showing the still frame.");
        },
      });
    } catch (error) {
      fail("3D could not start on this device — showing the still frame.");
    }
  };

  if (pauseButton) {
    pauseButton.addEventListener("click", () => {
      if (!scene) return;
      scene.togglePause();
    });
  }
  if (replayButton) {
    replayButton.addEventListener("click", () => {
      if (scene) scene.replay();
    });
  }

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let pointerId = null;

  root.addEventListener("pointerdown", (event) => {
    if (!scene || event.target.closest("button, a")) return;
    dragging = true;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    root.classList.add("is-dragging");
    if (root.setPointerCapture && pointerId !== null) {
      try {
        root.setPointerCapture(pointerId);
      } catch (error) {
        /* ignore */
      }
    }
  });

  root.addEventListener("pointermove", (event) => {
    if (!scene || !dragging || event.pointerId !== pointerId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    scene.orbitBy(dx, dy);
  });

  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    root.classList.remove("is-dragging");
    if (root.releasePointerCapture && pointerId !== null) {
      try {
        root.releasePointerCapture(pointerId);
      } catch (error) {
        /* ignore */
      }
    }
    pointerId = null;
  };
  root.addEventListener("pointerup", endDrag);
  root.addEventListener("pointercancel", endDrag);
  root.addEventListener("lostpointercapture", endDrag);

  root.addEventListener("keydown", (event) => {
    if (!scene) return;
    if (event.key === "ArrowLeft") scene.orbitBy(-18, 0);
    else if (event.key === "ArrowRight") scene.orbitBy(18, 0);
    else if (event.key === "ArrowUp") scene.orbitBy(0, -18);
    else if (event.key === "ArrowDown") scene.orbitBy(0, 18);
  });

  setModeUI(currentMode);

  const launch = () => start();
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(launch, { timeout: 900 });
  } else {
    window.setTimeout(launch, 80);
  }
}

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */

function boot() {
  setupCopy();
  setupChrome();
  setupTabs();
  setupToolFilter();
  setupVideo();
  setupScene();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
