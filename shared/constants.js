(function (root) {
  "use strict";

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    autoSkip: true,
    autoMute: true,
    fastForwardAd: true,
    customKeywords: []
  });

  const DEFAULT_STATS = Object.freeze({
    skipped: 0,
    muted: 0
  });

  const BUILTIN_SKIP_KEYWORDS = Object.freeze([
    "skip",
    "skip ad",
    "skip ads",
    "skip survey",
    "lewati",
    "lewati iklan",
    "lewati iklan ini",
    "lewati survei",
    "lewati survey"
  ]);

  const AD_ONLY_NEXT_KEYWORDS = Object.freeze([
    "next",
    "berikutnya",
    "tutup iklan"
  ]);

  const EXCLUDED_PHRASES = Object.freeze([
    "skip navigation",
    "lewati navigasi",
    "skip to",
    "lewati ke",
    "skip intro",
    "lewati intro",
    "skip trial",
    "lewati uji coba",
    "skip forward",
    "skip back",
    "skip ahead",
    "lewati maju",
    "lewati mundur"
  ]);

  const STRICT_SKIP_BUTTON_SELECTORS = Object.freeze([
    ".ytp-skip-ad-button",
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-ad-skip-button-text",
    ".ytp-skip-ad-button__text",
    ".ytp-ad-survey-dedupe-button",
    ".ytp-ad-survey-skip-button",
    'button[id^="skip-button"]',
    '[id^="skip-button"] button'
  ]);

  const CONTAINER_SKIP_BUTTON_SELECTORS = Object.freeze([
    ".ytp-skip-ad button",
    '.ytp-skip-ad [role="button"]',
    ".ytp-ad-skip-button-slot button",
    '.ytp-ad-skip-button-slot [role="button"]',
    ".ytp-ad-skip-button-container button",
    '.ytp-ad-skip-button-container [role="button"]',
    ".ytp-ad-player-overlay-layout__skip-or-preview-container button",
    '.ytp-ad-player-overlay-layout__skip-or-preview-container [role="button"]',
    '.ytp-ad-module button[aria-label*="skip" i]',
    '.ytp-ad-module button[aria-label*="lewati" i]'
  ]);

  const SKIP_BUTTON_SELECTORS = Object.freeze([
    ...STRICT_SKIP_BUTTON_SELECTORS,
    ...CONTAINER_SKIP_BUTTON_SELECTORS
  ]);

  const OVERLAY_CLOSE_SELECTORS = Object.freeze([
    ".ytp-ad-overlay-close-button"
  ]);

  const AD_OVERLAY_SELECTORS = Object.freeze([
    ".ytp-ad-player-overlay",
    ".ytp-ad-player-overlay-layout",
    ".ytp-ad-action-interstitial",
    ".ytp-ad-survey-player-overlay",
    ".ytp-ad-survey",
    ".ytp-ad-survey-interstitial",
    ".ytp-ad-survey-questions"
  ]);

  const AD_ONLY_CONTAINER_SELECTORS = Object.freeze([
    ".ytp-skip-ad",
    ".ytp-ad-skip-button-slot",
    ".ytp-ad-skip-button-container",
    ".ytp-ad-player-overlay-layout__skip-or-preview-container",
    ".ytp-ad-action-interstitial",
    ".ytp-ad-survey-player-overlay",
    ".ytp-ad-survey",
    ".ytp-ad-survey-interstitial"
  ]);

  const AD_CONTAINER_SELECTORS = Object.freeze([
    ".ytp-ad-module",
    ".ytp-ad-player-overlay",
    ".ytp-ad-player-overlay-layout",
    ".ytp-ad-action-interstitial",
    ".ytp-ad-survey-player-overlay",
    ".ytp-ad-survey",
    ".ytp-ad-survey-interstitial",
    ".ytp-ad-survey-questions",
    ".ytp-ad-skip-button-slot",
    ".ytp-ad-skip-button-container",
    ".ytp-skip-ad",
    "#movie_player",
    "ytmusic-player"
  ]);

  const AD_FAST_FORWARD_RATES = Object.freeze([16, 8, 4]);
  const MAX_NORMAL_PLAYBACK_RATE = 4;

  const STORAGE_KEYS = Object.freeze({
    SETTINGS: "senyap_settings",
    STATS: "senyap_stats",
    LAST_LOG: "senyap_last_log"
  });

  const MESSAGE_TYPES = Object.freeze({
    RECORD_STAT: "SENYAP_RECORD_STAT",
    RESET_STATS: "SENYAP_RESET_STATS",
    GET_STATUS: "SENYAP_GET_STATUS",
    TAB_STATE: "SENYAP_TAB_STATE"
  });

  const api = {
    DEFAULT_SETTINGS,
    DEFAULT_STATS,
    BUILTIN_SKIP_KEYWORDS,
    AD_ONLY_NEXT_KEYWORDS,
    EXCLUDED_PHRASES,
    STRICT_SKIP_BUTTON_SELECTORS,
    CONTAINER_SKIP_BUTTON_SELECTORS,
    SKIP_BUTTON_SELECTORS,
    OVERLAY_CLOSE_SELECTORS,
    AD_OVERLAY_SELECTORS,
    AD_ONLY_CONTAINER_SELECTORS,
    AD_CONTAINER_SELECTORS,
    AD_FAST_FORWARD_RATES,
    MAX_NORMAL_PLAYBACK_RATE,
    STORAGE_KEYS,
    MESSAGE_TYPES
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SenyapConstants = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
