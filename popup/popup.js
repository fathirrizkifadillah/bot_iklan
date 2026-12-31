(function () {
  "use strict";

  const C = globalThis.SenyapConstants;
  const L = globalThis.SenyapLogic;

  const els = {
    viewMain: document.getElementById("view-main"),
    viewKeywords: document.getElementById("view-keywords"),
    statusDot: document.getElementById("status-dot"),
    statusText: document.getElementById("status-text"),
    reloadBanner: document.getElementById("reload-banner"),
    btnReloadTab: document.getElementById("btn-reload-tab"),
    statSkipped: document.getElementById("stat-skipped"),
    statMuted: document.getElementById("stat-muted"),
    lastLogText: document.getElementById("last-log-text"),
    controlsList: document.getElementById("controls-list"),
    toggleEnabled: document.getElementById("toggle-enabled"),
    toggleAutoSkip: document.getElementById("toggle-auto-skip"),
    toggleAutoMute: document.getElementById("toggle-auto-mute"),
    toggleFastForward: document.getElementById("toggle-fast-forward"),
    keywordCount: document.getElementById("keyword-count"),
    btnOpenKeywords: document.getElementById("btn-open-keywords"),
    btnResetStats: document.getElementById("btn-reset-stats"),
    btnBack: document.getElementById("btn-back"),
    builtinKeywords: document.getElementById("builtin-keywords"),
    customKeywords: document.getElementById("custom-keywords"),
    customEmpty: document.getElementById("custom-empty"),
    keywordForm: document.getElementById("keyword-form"),
    keywordInput: document.getElementById("keyword-input"),
    keywordError: document.getElementById("keyword-error")
  };

  let settings = L.sanitizeSettings(C.DEFAULT_SETTINGS);
  let stats = L.sanitizeStats(C.DEFAULT_STATS);
  let tabStatus = null;
  let activeTabId = null;
  let resetTimer = null;
  let statusPollId = null;

  function setSwitchState(btn, checked, disabled) {
    btn.setAttribute("aria-checked", checked ? "true" : "false");
    btn.disabled = Boolean(disabled);
  }

  function renderStatusLine() {
    const needsReload = Boolean(settings.enabled && tabStatus && tabStatus.needsReload);
    els.reloadBanner.hidden = !needsReload;

    if (!settings.enabled) {
      els.statusDot.dataset.state = "paused";
      els.statusText.textContent = "Bot dijeda sementara";
      return;
    }

    if (needsReload) {
      els.statusDot.dataset.state = "muting";
      els.statusText.textContent = "Perlu refresh tab ini";
      return;
    }

    if (tabStatus && tabStatus.adActive) {
      els.statusDot.dataset.state = "muting";
      const clickSent =
        typeof tabStatus.debugStatus === "string" && tabStatus.debugStatus.startsWith("clicked:");
      const seeked = tabStatus.debugStatus === "seeked";
      if (tabStatus.mutedByBot) {
        els.statusText.textContent = clickSent
          ? "Iklan dibisukan, klik dikirim"
          : seeked
            ? "Iklan dibisukan, dilewati"
            : "Iklan dibisukan";
      } else {
        els.statusText.textContent = clickSent
          ? "Iklan terdeteksi, klik dikirim"
          : seeked
            ? "Iklan dilewati"
            : "Iklan terdeteksi";
      }
      return;
    }

    if (tabStatus && tabStatus.host) {
      els.statusDot.dataset.state = "active";
      els.statusText.textContent = `Memantau ${tabStatus.host}`;
      return;
    }

    els.statusDot.dataset.state = "paused";
    els.statusText.textContent = "Buka YouTube untuk mulai";
  }

  function renderSettings() {
    setSwitchState(els.toggleEnabled, settings.enabled, false);
    setSwitchState(els.toggleAutoSkip, settings.autoSkip, !settings.enabled);
    setSwitchState(els.toggleAutoMute, settings.autoMute, !settings.enabled);
    setSwitchState(els.toggleFastForward, settings.fastForwardAd, !settings.enabled);

    els.controlsList.classList.toggle("is-dimmed", !settings.enabled);

    const totalKeywords = C.BUILTIN_SKIP_KEYWORDS.length + settings.customKeywords.length;
    els.keywordCount.textContent = String(totalKeywords);

    renderStatusLine();
    renderKeywords();
  }

  function renderStats() {
    els.statSkipped.textContent = String(stats.skipped);
    els.statMuted.textContent = String(stats.muted);
  }

  function renderLastLog(entry) {
    if (entry && typeof entry.text === "string" && entry.text.trim()) {
      els.lastLogText.textContent = entry.text;
      els.lastLogText.title = entry.text;
    } else {
      els.lastLogText.textContent = "Menunggu iklan";
      els.lastLogText.title = "";
    }
  }

  function createTokenElement(label, removable) {
    const span = document.createElement("span");
    span.className = "token";

    const text = document.createElement("span");
    text.textContent = label;
    span.appendChild(text);

    if (removable) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "token-remove";
      removeBtn.setAttribute("aria-label", `Hapus kata kunci ${label}`);
      removeBtn.textContent = "×";
      removeBtn.addEventListener("click", () => {
        removeCustomKeyword(label);
      });
      span.appendChild(removeBtn);
    }

    return span;
  }

  function renderKeywords() {
    els.builtinKeywords.textContent = "";
    for (const kw of C.BUILTIN_SKIP_KEYWORDS) {
      els.builtinKeywords.appendChild(createTokenElement(kw, false));
    }

    els.customKeywords.textContent = "";
    const hasCustom = settings.customKeywords.length > 0;
    els.customEmpty.hidden = hasCustom;

    for (const kw of settings.customKeywords) {
      els.customKeywords.appendChild(createTokenElement(kw, true));
    }
  }

  function saveSettings(nextSettings) {
    settings = L.sanitizeSettings(nextSettings);
    renderSettings();
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.set({ [C.STORAGE_KEYS.SETTINGS]: settings });
    }
  }

  function showKeywordError(message) {
    if (!message) {
      els.keywordError.hidden = true;
      els.keywordError.textContent = "";
      return;
    }
    els.keywordError.hidden = false;
    els.keywordError.textContent = message;
  }

  function addCustomKeyword(rawValue) {
    const normalized = L.normalizeText(rawValue);
    if (normalized.length < 2) {
      showKeywordError("Masukkan minimal 2 karakter.");
      return;
    }
    if (L.isCountdownText(normalized) || L.isExcludedPhrase(normalized)) {
      showKeywordError("Kata kunci ini bertabrakan dengan hitung mundur atau navigasi.");
      return;
    }
    if (
      C.BUILTIN_SKIP_KEYWORDS.includes(normalized) ||
      settings.customKeywords.includes(normalized)
    ) {
      showKeywordError("Kata kunci sudah ada di daftar.");
      return;
    }
    if (settings.customKeywords.length >= 20) {
      showKeywordError("Maksimal 20 kata kunci tambahan.");
      return;
    }

    showKeywordError("");
    els.keywordInput.value = "";
    saveSettings({
      ...settings,
      customKeywords: [...settings.customKeywords, normalized]
    });
  }

  function removeCustomKeyword(keyword) {
    saveSettings({
      ...settings,
      customKeywords: settings.customKeywords.filter((item) => item !== keyword)
    });
  }

  function switchView(target) {
    const showKeywords = target === "keywords";
    els.viewMain.hidden = showKeywords;
    els.viewKeywords.hidden = !showKeywords;
    showKeywordError("");
    if (showKeywords) {
      els.keywordInput.focus();
    } else {
      els.btnOpenKeywords.focus();
    }
  }

  function queryActiveYouTubeTab() {
    if (typeof chrome === "undefined" || !chrome.tabs?.query) return;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError || !tabs || !tabs[0]) return;
      const tab = tabs[0];
      const url = tab.url || "";
      const isSupportedUrl =
        url.startsWith("https://www.youtube.com/") ||
        url.startsWith("https://m.youtube.com/") ||
        url.startsWith("https://music.youtube.com/");

      if (!isSupportedUrl || typeof tab.id !== "number") {
        activeTabId = null;
        tabStatus = null;
        renderStatusLine();
        return;
      }

      activeTabId = tab.id;
      const fallbackHost = new URL(url).hostname;
      chrome.tabs.sendMessage(tab.id, { type: C.MESSAGE_TYPES.GET_STATUS }, (resp) => {
        if (chrome.runtime.lastError || !resp) {
          tabStatus = { host: fallbackHost, adActive: false, mutedByBot: false, needsReload: true };
        } else {
          tabStatus = { ...resp, needsReload: false };
        }
        renderStatusLine();
      });
    });
  }

  function bindEvents() {
    els.toggleEnabled.addEventListener("click", () => {
      saveSettings({ ...settings, enabled: !settings.enabled });
    });

    els.toggleAutoSkip.addEventListener("click", () => {
      if (!settings.enabled) return;
      saveSettings({ ...settings, autoSkip: !settings.autoSkip });
    });

    els.toggleAutoMute.addEventListener("click", () => {
      if (!settings.enabled) return;
      saveSettings({ ...settings, autoMute: !settings.autoMute });
    });

    els.toggleFastForward.addEventListener("click", () => {
      if (!settings.enabled) return;
      saveSettings({ ...settings, fastForwardAd: !settings.fastForwardAd });
    });

    els.btnReloadTab.addEventListener("click", () => {
      if (typeof chrome !== "undefined" && chrome.tabs?.reload && typeof activeTabId === "number") {
        els.btnReloadTab.disabled = true;
        els.btnReloadTab.textContent = "Memuat...";
        chrome.tabs.reload(activeTabId, {}, () => {
          void chrome.runtime.lastError;
          setTimeout(() => {
            els.btnReloadTab.disabled = false;
            els.btnReloadTab.textContent = "Refresh";
            queryActiveYouTubeTab();
          }, 900);
        });
      }
    });

    els.btnOpenKeywords.addEventListener("click", () => switchView("keywords"));
    els.btnBack.addEventListener("click", () => switchView("main"));

    els.keywordForm.addEventListener("submit", (event) => {
      event.preventDefault();
      addCustomKeyword(els.keywordInput.value);
    });

    els.keywordInput.addEventListener("input", () => {
      if (!els.keywordError.hidden) showKeywordError("");
    });

    els.btnResetStats.addEventListener("click", () => {
      const finishReset = () => {
        stats = L.sanitizeStats(C.DEFAULT_STATS);
        renderStats();
        renderLastLog(null);
        els.btnResetStats.textContent = "Direset";
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          els.btnResetStats.textContent = "Reset hitungan";
        }, 1200);
      };

      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: C.MESSAGE_TYPES.RESET_STATS }, () => {
          void chrome.runtime.lastError;
          finishReset();
        });
      } else {
        finishReset();
      }
    });

    if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (changes[C.STORAGE_KEYS.SETTINGS]) {
          settings = L.sanitizeSettings(changes[C.STORAGE_KEYS.SETTINGS].newValue);
          renderSettings();
        }
        if (changes[C.STORAGE_KEYS.STATS]) {
          stats = L.sanitizeStats(changes[C.STORAGE_KEYS.STATS].newValue);
          renderStats();
        }
        if (changes[C.STORAGE_KEYS.LAST_LOG]) {
          renderLastLog(changes[C.STORAGE_KEYS.LAST_LOG].newValue);
        }
      });
    }

    window.addEventListener("unload", () => {
      if (statusPollId !== null) {
        clearInterval(statusPollId);
        statusPollId = null;
      }
    });
  }

  function init() {
    bindEvents();
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.get(
        [C.STORAGE_KEYS.SETTINGS, C.STORAGE_KEYS.STATS, C.STORAGE_KEYS.LAST_LOG],
        (res) => {
          if (!chrome.runtime.lastError && res) {
            settings = L.sanitizeSettings(res[C.STORAGE_KEYS.SETTINGS]);
            stats = L.sanitizeStats(res[C.STORAGE_KEYS.STATS]);
            renderLastLog(res[C.STORAGE_KEYS.LAST_LOG]);
          }
          renderSettings();
          renderStats();
          queryActiveYouTubeTab();
          statusPollId = setInterval(queryActiveYouTubeTab, 1000);
        }
      );
    } else {
      renderSettings();
      renderStats();
      renderLastLog(null);
    }
  }

  init();
})();
