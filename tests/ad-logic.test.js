const test = require("node:test");
const assert = require("node:assert/strict");

const C = require("../shared/constants.js");
const L = require("../shared/ad-logic.js");

test("sanitizeSettings applies defaults and deduplicates custom keywords", () => {
  const clean = L.sanitizeSettings({
    enabled: false,
    autoMute: "invalid",
    customKeywords: ["  Tutup Iklan ", "a", "tutup iklan", "Lanjut"]
  });

  assert.equal(clean.enabled, false);
  assert.equal(clean.autoSkip, C.DEFAULT_SETTINGS.autoSkip);
  assert.equal(clean.autoMute, C.DEFAULT_SETTINGS.autoMute);
  assert.equal(clean.fastForwardAd, C.DEFAULT_SETTINGS.fastForwardAd);
  assert.deepEqual(clean.customKeywords, ["tutup iklan", "lanjut"]);
});

test("sanitizeStats handles invalid and negative numbers", () => {
  assert.deepEqual(L.sanitizeStats(null), { skipped: 0, muted: 0 });
  assert.deepEqual(L.sanitizeStats({ skipped: -4, muted: 12.9 }), { skipped: 0, muted: 12 });
});

test("isCountdownText identifies countdown strings (ID/EN) and avoids false positives", () => {
  assert.equal(L.isCountdownText("5"), true);
  assert.equal(L.isCountdownText("0:04"), true);
  assert.equal(L.isCountdownText("5 dtk"), true);
  assert.equal(L.isCountdownText("5 detik"), true);
  assert.equal(L.isCountdownText("5s"), true);
  assert.equal(L.isCountdownText("Skip in 5"), true);
  assert.equal(L.isCountdownText("Lewati dalam 5"), true);
  assert.equal(L.isCountdownText("Iklan dapat dilewati dalam 3"), true);

  assert.equal(L.isCountdownText("Skip"), false);
  assert.equal(L.isCountdownText("Lewati iklan"), false);
  assert.equal(L.isCountdownText("Lewati iklan ini"), false);
  assert.equal(L.isCountdownText("Lewati survei"), false);
});

test("matchesSkipKeyword handles ID, EN, punctuation, survey, ad-only next, and rejects player controls", () => {
  assert.equal(L.matchesSkipKeyword("Skip"), true);
  assert.equal(L.matchesSkipKeyword("Skip Ads"), true);
  assert.equal(L.matchesSkipKeyword("Skip survey"), true);
  assert.equal(L.matchesSkipKeyword("Skip ›"), true);
  assert.equal(L.matchesSkipKeyword("  LEWATI  "), true);
  assert.equal(L.matchesSkipKeyword("Lewati»"), true);
  assert.equal(L.matchesSkipKeyword("Lewati iklan."), true);
  assert.equal(L.matchesSkipKeyword("Lewati iklan ini"), true);
  assert.equal(L.matchesSkipKeyword("Lewati survei"), true);

  assert.equal(L.matchesSkipKeyword("Tutup iklan", [], false), false);
  assert.equal(L.matchesSkipKeyword("Tutup iklan", [], true), true);
  assert.equal(L.matchesSkipKeyword("Lewati sponsor", ["lewati sponsor"]), true);

  assert.equal(L.matchesSkipKeyword("Berikutnya", [], false), false);
  assert.equal(L.matchesSkipKeyword("Next", [], false), false);
  assert.equal(L.matchesSkipKeyword("Berikutnya", [], true), true);
  assert.equal(L.matchesSkipKeyword("Next", [], true), true);

  // Must not match partial words or navigation/player controls
  assert.equal(L.matchesSkipKeyword("Melewati"), false);
  assert.equal(L.matchesSkipKeyword("Skipping"), false);
  assert.equal(L.matchesSkipKeyword("Mulai sekarang"), false);
  assert.equal(L.matchesSkipKeyword("Mengapa iklan ini?"), false);
  assert.equal(L.matchesSkipKeyword("Skip navigation"), false);
  assert.equal(L.matchesSkipKeyword("Lewati navigasi"), false);
  assert.equal(L.matchesSkipKeyword("Skip forward 10 seconds"), false);
  assert.equal(L.matchesSkipKeyword("Skip to main content"), false);
  assert.equal(L.matchesSkipKeyword("Skip intro"), false);
  assert.equal(L.matchesSkipKeyword("Lewati dalam 4"), false);
});

test("isSkipCandidateClickable enforces strict vs container selectors, ad-only next, and countdown guard", () => {
  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: true,
      text: "Lewati",
      ariaLabel: "Lewati dalam 0",
      disabled: false,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    true
  );

  // Container selector must NOT click unrelated info buttons inside the ad slot
  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: false,
      selectorMatched: true,
      inAdOnlyContainer: true,
      text: "Mengapa iklan ini?",
      ariaLabel: "Mengapa iklan ini?",
      disabled: false,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    false
  );

  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: false,
      selectorMatched: false,
      inAdOnlyContainer: true,
      text: "Berikutnya",
      ariaLabel: "",
      disabled: false,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    true
  );

  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: false,
      selectorMatched: false,
      inAdOnlyContainer: false,
      text: "Berikutnya",
      ariaLabel: "Berikutnya (SHIFT+n)",
      disabled: false,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    false
  );

  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: false,
      selectorMatched: false,
      text: "Lewati survei",
      ariaLabel: "",
      disabled: false,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    true
  );

  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: true,
      text: "5",
      ariaLabel: "Lewati dalam 5",
      disabled: false,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    false
  );

  assert.equal(
    L.isSkipCandidateClickable({
      strictSelectorMatched: true,
      text: "Skip",
      ariaLabel: "",
      disabled: true,
      ariaDisabled: null,
      ariaHidden: null,
      visible: true
    }),
    false
  );
});

test("parseDurationLabelToSeconds parses hh:mm:ss, mm:ss, and seconds safely", () => {
  assert.equal(L.parseDurationLabelToSeconds("1:02:10"), 3730);
  assert.equal(L.parseDurationLabelToSeconds("0:15"), 15);
  assert.equal(L.parseDurationLabelToSeconds("1:05"), 65);
  assert.equal(L.parseDurationLabelToSeconds("12"), 12);
  assert.equal(L.parseDurationLabelToSeconds(""), null);
});

test("extractAdPodLabel and buildStableAdSignature stay stable across ticking countdown timers", () => {
  assert.equal(L.extractAdPodLabel("Iklan 1 dari 3 • 0:15"), "1/3");
  assert.equal(L.extractAdPodLabel("Ad 2 of 2 · 0:30"), "2/2");
  assert.equal(L.extractAdPodLabel("Bersponsor 1/2"), "1/2");
  assert.equal(L.extractAdPodLabel("Bersponsor • 0:14"), "");

  const tick1 = L.buildStableAdSignature({
    kind: "video",
    podText: "Iklan 1 dari 2 • 0:15",
    advertiser: "hostinger.com",
    duration: 15.02,
    srcHint: "blob:https://www.youtube.com/aaa-111"
  });
  const tick2 = L.buildStableAdSignature({
    kind: "video",
    podText: "Iklan 1 dari 2 • 0:14",
    advertiser: "hostinger.com",
    duration: 14.98,
    srcHint: "blob:https://www.youtube.com/aaa-111"
  });
  const ad2 = L.buildStableAdSignature({
    kind: "video",
    podText: "Iklan 2 dari 2 • 0:15",
    advertiser: "shopee.co.id",
    duration: 15.0,
    srcHint: "blob:https://www.youtube.com/bbb-222"
  });

  assert.equal(tick1, tick2);
  assert.notEqual(tick1, ad2);
});

test("computeAdSeekTarget waits past 5s skip window, supports long ads, and blocks SSAI states", () => {
  // Before 5.6s skip window: do not seek early so skip button gets first chance
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      readyState: 4,
      currentTime: 1.2,
      duration: 15,
      bufferedRanges: [{ start: 0, end: 15 }],
      adRemainingSeconds: 14,
      lastMainDuration: null
    }),
    null
  );

  // Past 5.6s on buffered 15s ad -> jumps to duration - 0.2s
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      readyState: 4,
      currentTime: 5.7,
      duration: 15,
      bufferedRanges: [{ start: 0, end: 15 }],
      adRemainingSeconds: 9,
      lastMainDuration: null
    }),
    14.8
  );

  // Long 10-minute (600s) ad with matching adRemainingSeconds and partial buffer [0..45s] -> buffered hop when direct seek disabled
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      hasAdUi: true,
      readyState: 3,
      currentTime: 6.0,
      duration: 600,
      bufferedRanges: [{ start: 0, end: 45 }],
      adRemainingSeconds: 594,
      lastMainDuration: 1800,
      allowDirectEndSeek: false
    }),
    44.75
  );

  // Long 9:02 (542s) pre-roll ad on modern YouTube UI (no remaining badge, no lastMainDuration) -> direct jump near end!
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      hasAdUi: true,
      readyState: 4,
      currentTime: 6.2,
      duration: 542,
      bufferedRanges: [{ start: 0, end: 30 }],
      adRemainingSeconds: null,
      lastMainDuration: null,
      adEntryMediaTime: 0.2,
      allowDirectEndSeek: true
    }),
    541.8
  );

  // Same 9:02 pre-roll ad after direct seek already tried -> safe buffered hop fallback
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      hasAdUi: true,
      readyState: 4,
      currentTime: 6.2,
      duration: 542,
      bufferedRanges: [{ start: 0, end: 30 }],
      adRemainingSeconds: null,
      lastMainDuration: null,
      adEntryMediaTime: 0.2,
      allowDirectEndSeek: false
    }),
    29.75
  );

  // Long 10-minute media with NO ad UI (or mid-stream entry) and NO countdown/main duration -> refused safely
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      hasAdUi: false,
      readyState: 3,
      currentTime: 6.0,
      duration: 600,
      bufferedRanges: [{ start: 0, end: 600 }],
      adRemainingSeconds: null,
      lastMainDuration: null
    }),
    null
  );
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      hasAdUi: true,
      readyState: 3,
      currentTime: 220,
      duration: 600,
      bufferedRanges: [{ start: 0, end: 600 }],
      adRemainingSeconds: null,
      lastMainDuration: null,
      adEntryMediaTime: 210
    }),
    null
  );

  // SSAI mid-roll inside a 120s video with 15s ad remaining: must NOT seek main video
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      readyState: 4,
      currentTime: 6.0,
      duration: 120,
      bufferedRanges: [{ start: 0, end: 120 }],
      adRemainingSeconds: 15,
      lastMainDuration: null
    }),
    null
  );

  // SSAI matching lastMainDuration: must NOT seek
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      readyState: 4,
      currentTime: 6.0,
      duration: 90,
      bufferedRanges: [{ start: 0, end: 90 }],
      adRemainingSeconds: 84,
      lastMainDuration: 90
    }),
    null
  );

  // Ended ad (static interstitial card after video ad finished): do not seek
  assert.equal(
    L.computeAdSeekTarget({
      isAdInterrupting: true,
      readyState: 4,
      ended: true,
      currentTime: 15,
      duration: 15,
      bufferedRanges: [{ start: 0, end: 15 }],
      adRemainingSeconds: 5,
      lastMainDuration: 600
    }),
    null
  );
});

test("ad session controller saves/restores audio cleanly, avoids double-counting metadata load, and never saves 16x", () => {
  const ctrl = L.createAdSessionController();

  // Ad 1 enters while metadata duration is still 0 (and stale 16x rate somehow present)
  const ad1Init = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    fallbackNormalAudio: { muted: false, playbackRate: 1.25 },
    settings: C.DEFAULT_SETTINGS,
    adSignature: "video|1/3||0|aaa"
  });
  assert.equal(ad1Init.adEntered, true);
  assert.equal(ad1Init.newAdUnit, true);
  assert.equal(ad1Init.mutedByBot, true);
  assert.equal(ad1Init.setMuted, true);
  assert.equal(ad1Init.setPlaybackRate, 16);

  // Metadata finishes loading (duration 0 -> 15) for SAME Ad 1: must NOT count as newAdUnit
  const ad1Meta = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: "video|1/3|hostinger|15|aaa"
  });
  assert.equal(ad1Meta.newAdUnit, false);

  // Ad 2 starts immediately
  const ad2 = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: "video|2/3|shopee|30|bbb"
  });
  assert.equal(ad2.adEntered, false);
  assert.equal(ad2.newAdUnit, true);

  // Ad 3 starts immediately
  const ad3 = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: "video|3/3|tokopedia|600|ccc"
  });
  assert.equal(ad3.newAdUnit, true);

  // Ad pod finishes: restores user's original unmuted=false and 1.25x speed (NOT 16x!)
  const exited = ctrl.step({
    isAdPresent: false,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS
  });
  assert.equal(exited.adExited, true);
  assert.equal(exited.setMuted, false);
  assert.equal(exited.setPlaybackRate, 1.25);
  assert.equal(ctrl.isActive(), false);
});

test("ad session controller respects manual mute and immediate pause toggle", () => {
  const ctrl = L.createAdSessionController();

  const enterMuted = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 1,
    settings: C.DEFAULT_SETTINGS,
    adSignature: "video|||15|muted"
  });
  assert.equal(enterMuted.mutedByBot, false);
  assert.equal(enterMuted.setMuted, true);

  const exitMuted = ctrl.step({
    isAdPresent: false,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS
  });
  assert.equal(exitMuted.setMuted, true);
  assert.equal(exitMuted.setPlaybackRate, 1);

  ctrl.step({
    isAdPresent: true,
    mediaMuted: false,
    mediaPlaybackRate: 1,
    settings: C.DEFAULT_SETTINGS,
    adSignature: "video|||15|disable"
  });
  const pausedMidAd = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: { ...C.DEFAULT_SETTINGS, enabled: false },
    adSignature: "video|||15|disable"
  });
  assert.equal(pausedMidAd.adExited, true);
  assert.equal(pausedMidAd.setMuted, false);
  assert.equal(pausedMidAd.setPlaybackRate, 1);
});

test("ad session controller does not double-count live YouTube overlay hydration or clearing on the same ad", () => {
  const ctrl = L.createAdSessionController();
  const mseBlob = "blob:https://www.youtube.com/1111-2222";

  // 1. Ad enters before metadata/overlay loads
  const s1 = ctrl.step({
    isAdPresent: true,
    mediaMuted: false,
    mediaPlaybackRate: 1,
    settings: C.DEFAULT_SETTINGS,
    adSignature: L.buildStableAdSignature({ kind: "video", duration: 0, srcHint: "" })
  });
  assert.equal(s1.newAdUnit, true);

  // 2. Video metadata loads (15s) before advertiser overlay mounts
  const s2 = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: L.buildStableAdSignature({ kind: "video", duration: 15.02, srcHint: mseBlob })
  });
  assert.equal(s2.newAdUnit, false);

  // 3. Advertiser overlay and pod badge hydrate on the SAME 15s ad
  const s3 = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: L.buildStableAdSignature({
      kind: "video",
      podText: "Iklan 1 dari 2",
      advertiser: "Gudang Garam",
      duration: 15.02,
      srcHint: mseBlob
    })
  });
  assert.equal(s3.newAdUnit, false);

  // 4. Overlay clears while Lewati button fades in on the SAME ad
  const s4 = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: L.buildStableAdSignature({ kind: "video", duration: 15.02, srcHint: mseBlob })
  });
  assert.equal(s4.newAdUnit, false);

  // 5. Genuine second ad (same 15s duration & same MSE blob URL, different pod/advertiser) MUST count!
  const s5 = ctrl.step({
    isAdPresent: true,
    mediaMuted: true,
    mediaPlaybackRate: 16,
    settings: C.DEFAULT_SETTINGS,
    adSignature: L.buildStableAdSignature({
      kind: "video",
      podText: "Iklan 2 dari 2",
      advertiser: "Tokopedia",
      duration: 15.02,
      srcHint: mseBlob
    })
  });
  assert.equal(s5.newAdUnit, true);
});
