importScripts("/shared/constants.js", "/shared/ad-logic.js");

(function () {
  "use strict";

  const C = globalThis.SenyapConstants;
  const L = globalThis.SenyapLogic;

  let statQueue = Promise.resolve();
  const mutedTabIds = new Set();

  function ensureDefaults() {
    chrome.storage.local.get([C.STORAGE_KEYS.SETTINGS, C.STORAGE_KEYS.STATS], (res) => {
      if (chrome.runtime.lastError) return;

      const updates = {};
      if (!res[C.STORAGE_KEYS.SETTINGS]) {
        updates[C.STORAGE_KEYS.SETTINGS] = L.sanitizeSettings(C.DEFAULT_SETTINGS);
      }
      if (!res[C.STORAGE_KEYS.STATS]) {
        updates[C.STORAGE_KEYS.STATS] = L.sanitizeStats(C.DEFAULT_STATS);
      }

      if (Object.keys(updates).length > 0) {
        chrome.storage.local.set(updates);
      }

      const currentSettings = L.sanitizeSettings(res[C.STORAGE_KEYS.SETTINGS]);
      syncGlobalBadge(currentSettings.enabled);
    });
  }

  function clearAllTabBadges() {
    for (const tabId of mutedTabIds) {
      chrome.action.setBadgeText({ text: "", tabId }, () => {
        void chrome.runtime.lastError;
      });
    }
    mutedTabIds.clear();
  }

  function syncGlobalBadge(enabled) {
    if (enabled) {
      chrome.action.setBadgeText({ text: "" });
    } else {
      clearAllTabBadges();
      chrome.action.setBadgeBackgroundColor({ color: "#4B5563" });
      chrome.action.setBadgeText({ text: "OFF" });
    }
  }

  function syncTabBadge(tabId, mutedByBot) {
    if (typeof tabId !== "number") return;

    chrome.storage.local.get([C.STORAGE_KEYS.SETTINGS], (res) => {
      if (chrome.runtime.lastError) return;
      const current = L.sanitizeSettings(res[C.STORAGE_KEYS.SETTINGS]);

      // When disabled globally, clear per-tab badge so the global "OFF" badge takes over cleanly.
      if (!current.enabled) {
        mutedTabIds.delete(tabId);
        chrome.action.setBadgeText({ text: "", tabId }, () => {
          void chrome.runtime.lastError;
        });
        return;
      }

      if (mutedByBot) {
        mutedTabIds.add(tabId);
        chrome.action.setBadgeBackgroundColor({ color: "#C98A4B", tabId }, () => {
          void chrome.runtime.lastError;
        });
        chrome.action.setBadgeText({ text: "MUTE", tabId }, () => {
          void chrome.runtime.lastError;
        });
      } else {
        mutedTabIds.delete(tabId);
        chrome.action.setBadgeText({ text: "", tabId }, () => {
          void chrome.runtime.lastError;
        });
      }
    });
  }

  function enqueueStatUpdate(kind) {
    statQueue = statQueue.then(
      () =>
        new Promise((resolve) => {
          chrome.storage.local.get([C.STORAGE_KEYS.STATS], (res) => {
            if (chrome.runtime.lastError) {
              resolve();
              return;
            }
            const stats = L.sanitizeStats(res[C.STORAGE_KEYS.STATS]);
            if (kind === "skip") stats.skipped += 1;
            if (kind === "mute") stats.muted += 1;
            chrome.storage.local.set({ [C.STORAGE_KEYS.STATS]: stats }, resolve);
          });
        })
    );
    return statQueue;
  }

  function resetStats() {
    statQueue = statQueue.then(
      () =>
        new Promise((resolve) => {
          chrome.storage.local.set(
            {
              [C.STORAGE_KEYS.STATS]: L.sanitizeStats(C.DEFAULT_STATS),
              [C.STORAGE_KEYS.LAST_LOG]: null
            },
            resolve
          );
        })
    );
    return statQueue;
  }

  chrome.runtime.onInstalled.addListener((details) => {
    ensureDefaults();
    if (details && details.reason === "install") {
      chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") }, () => {
        void chrome.runtime.lastError;
      });
    }
  });

  chrome.runtime.onStartup.addListener(() => {
    ensureDefaults();
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    mutedTabIds.delete(tabId);
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === "loading" && mutedTabIds.has(tabId)) {
      mutedTabIds.delete(tabId);
      chrome.action.setBadgeText({ text: "", tabId }, () => {
        void chrome.runtime.lastError;
      });
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[C.STORAGE_KEYS.SETTINGS]) {
      const updated = L.sanitizeSettings(changes[C.STORAGE_KEYS.SETTINGS].newValue);
      syncGlobalBadge(updated.enabled);
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return false;

    if (message.type === C.MESSAGE_TYPES.RECORD_STAT) {
      enqueueStatUpdate(message.kind).then(() => sendResponse({ ok: true }));
      return true;
    }

    if (message.type === C.MESSAGE_TYPES.RESET_STATS) {
      resetStats().then(() => sendResponse({ ok: true }));
      return true;
    }

    if (message.type === C.MESSAGE_TYPES.TAB_STATE) {
      syncTabBadge(sender?.tab?.id, Boolean(message.mutedByBot));
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
