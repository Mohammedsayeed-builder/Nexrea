import { createNexreaScene } from "../../src/js/scene.js";

async function boot() {
  const params = new URLSearchParams(location.search);
  const mode = params.get("mode") || "overview";

  try {
    await Promise.all([
      document.fonts.load('500 24px "Geist Mono"'),
      document.fonts.load('400 16px "Geist Mono"'),
      document.fonts.load('600 48px "Geist"'),
      document.fonts.ready,
    ]);
  } catch (error) {
    /* fonts are best-effort for the offline texture */
  }

  const canvas = document.getElementById("scene");
  const container = document.getElementById("stage");

  createNexreaScene({
    canvas,
    container,
    fallbackNote: null,
    onReady: () => {
      document.documentElement.dataset.ready = "true";
    },
    onError: (error) => {
      document.documentElement.dataset.error = String(error && error.message ? error.message : error);
    },
  });

  if (mode !== "overview") {
    // no-op for now; modes are driven from the same defaults
  }
}

boot();
