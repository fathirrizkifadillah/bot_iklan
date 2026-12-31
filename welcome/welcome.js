(function () {
  "use strict";

  const versionEl = document.getElementById("version-label");
  if (!versionEl) return;

  try {
    if (typeof chrome !== "undefined" && chrome.runtime && typeof chrome.runtime.getManifest === "function") {
      const manifest = chrome.runtime.getManifest();
      if (manifest && manifest.version) {
        versionEl.textContent = `Aktif (v${manifest.version})`;
      }
    }
  } catch {
    // Keep default "Aktif" label when opened outside extension context.
  }
})();
