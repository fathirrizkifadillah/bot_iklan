(function () {
  "use strict";

  const C = globalThis.SenyapConstants;
  const L = globalThis.SenyapLogic;

  if (!C || !L) return;

  const UNMUTE_GRACE_MS = 380;
  const SKIP_COOLDOWN_MS = 350;
  const CLICK_GRACE_BEFORE_SEEK_MS = 550;
  const SEEK_COOLDOWN_MS = 700;
  const HEARTBEAT_MS = 220;
  const STALL_STEPDOWN_MS = 1200;

  let settings = L.sanitizeSettings(C.DEFAULT_SETTINGS);
  const controller = L.createAdSessionController();

  let observedPlayer = null;
  let observedVideo = null;
  let playerObserver = null;
  let rootObserver = null;
  let heartbeatId = null;
  let unmuteTimer = null;
  let isEvaluating = false;
  let isDisposed = false;

  let lastSkipAt = 0;
  let firstSkipClickAt = 0;
  let lastSeekAt = 0;
  let lastSeekSig = "";
  let directEndSeekTried = false;
  let adEntryMediaTime = 0;
  let lastClickedBtn = null;
  let lastAdSig = "";
  let lastSkippedSig = "";
  let lastMainDuration = null;
  let lastNormalAudio = { muted: false, playbackRate: 1 };
  let lastReportedMutedByBot = null;
  let lastDebugClickSig = "";
  let lastDebugStatus = "idle";
  let lastSavedLogText = "";

  let activeFastRate = C.AD_FAST_FORWARD_RATES[0];
  let stallSince = 0;
  let lastProgressTime = -1;

  function isExtensionAlive() {
    try {
      return Boolean(chrome?.runtime?.id);
    } catch (_) {
      return false;
    }
  }

  function cleanup() {
    if (isDisposed) return;
    isDisposed = true;
    clearPendingUnmute();
    if (heartbeatId !== null) {
      clearInterval(heartbeatId);
      heartbeatId = null;
    }
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
    if (rootObserver) {
      rootObserver.disconnect();
      rootObserver = null;
    }
    detachVideoListeners(observedVideo);
    window.removeEventListener("yt-navigate-finish", onNavigate);
    window.removeEventListener("yt-page-data-updated", evaluatePlayer);
  }

  function isYouTubeMusic() {
    return location.hostname === "music.youtube.com";
  }

  function getPlayerElement() {
    const activeAdPlayers = document.querySelectorAll(
      ".html5-video-player.ad-showing, .html5-video-player.ad-interrupting"
    );
    for (const candidate of activeAdPlayers) {
      if (isElementVisible(candidate, isYouTubeMusic())) {
        return candidate;
      }
    }

    if (location.pathname.startsWith("/shorts")) {
      return (
        document.getElementById("shorts-player") ||
        document.querySelector("ytd-reel-video-renderer[is-active] .html5-video-player") ||
        document.getElementById("movie_player") ||
        document.querySelector(".html5-video-player")
      );
    }
    return document.getElementById("movie_player") || document.querySelector(".html5-video-player");
  }

  function getVideoElement(player) {
    if (player) {
      const inner = player.querySelector("video.html5-main-video") || player.querySelector("video");
      if (inner) return inner;
    }
    return document.querySelector("video.html5-main-video") || document.querySelector("video");
  }

  function isElementVisible(el, allowCollapsedPlayer) {
    if (!el || !el.isConnected) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;

    const selfStyle = getComputedStyle(el);
    if (selfStyle.display === "none" || selfStyle.visibility === "hidden" || parseFloat(selfStyle.opacity) === 0) {
      return false;
    }

    if (allowCollapsedPlayer) {
      return true;
    }

    let current = el.parentElement;
    for (let depth = 1; depth < 6 && current && current !== document.body; depth += 1) {
      const style = getComputedStyle(current);
      if (style.display === "none" || style.visibility === "hidden") {
        return false;
      }
      if (depth < 2 && parseFloat(style.opacity) === 0) {
        return false;
      }
      current = current.parentElement;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width >= 4 && rect.height >= 4) {
      return true;
    }

    if (selfStyle.display === "contents" && el.firstElementChild) {
      const childRect = el.firstElementChild.getBoundingClientRect();
      return childRect.width >= 4 && childRect.height >= 4;
    }

    return false;
  }

  function isAdCurrentlyPlaying(player, video) {
    if (player) {
      if (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting")) {
        return true;
      }
      for (const sel of C.AD_OVERLAY_SELECTORS) {
        const adOverlay = player.querySelector(sel);
        if (adOverlay && isElementVisible(adOverlay, isYouTubeMusic())) {
          return true;
        }
      }
    }

    if (
      video &&
      video.closest &&
      video.closest(".html5-video-player.ad-showing, .html5-video-player.ad-interrupting")
    ) {
      return true;
    }

    return false;
  }

  function getAdRemainingSeconds(player) {
    if (!player) return null;
    const remEl = player.querySelector(".ytp-ad-duration-remaining");
    if (!remEl) return null;
    return L.parseDurationLabelToSeconds(remEl.textContent || "");
  }

  function getAdSignature(player, video) {
    const podBadge = player
      ? player.querySelector(".ytp-ad-simple-ad-badge, .ytp-ad-badge, .ytp-ad-text")
      : null;
    const advertiserEl = player
      ? player.querySelector(".ytp-ad-visit-advertiser-button, .ytp-ad-action-interstitial-headline")
      : null;
    const kind = player?.querySelector(".ytp-ad-survey, .ytp-ad-survey-player-overlay")
      ? "survey"
      : player?.querySelector(".ytp-ad-action-interstitial")
        ? "interstitial"
        : "video";

    return L.buildStableAdSignature({
      kind,
      podText: podBadge ? podBadge.textContent || "" : "",
      advertiser: advertiserEl ? advertiserEl.textContent || "" : "",
      duration: video ? video.duration : 0,
      srcHint: video && video.currentSrc ? video.currentSrc : ""
    });
  }

  function sendMessageSafe(payload) {
    try {
      if (!isExtensionAlive()) return;
      chrome.runtime.sendMessage(payload, () => {
        void chrome.runtime.lastError;
      });
    } catch (_) {
      // Extension context may be invalidated after reload; ignore safely.
    }
  }

  function saveLastLog(summary) {
    if (!summary || summary === lastSavedLogText) return;
    lastSavedLogText = summary;
    try {
      if (!chrome?.storage?.local || !C.STORAGE_KEYS.LAST_LOG) return;
      chrome.storage.local.set({
        [C.STORAGE_KEYS.LAST_LOG]: {
          text: summary,
          at: Date.now()
        }
      });
    } catch (_) {
      // Ignore storage access failures during unload.
    }
  }

  function reportTabState(mutedByBot) {
    if (lastReportedMutedByBot === mutedByBot) return;
    lastReportedMutedByBot = mutedByBot;
    sendMessageSafe({
      type: C.MESSAGE_TYPES.TAB_STATE,
      mutedByBot: Boolean(mutedByBot)
    });
  }

  function setVideoMutedSafe(video, muted) {
    if (!video || typeof muted !== "boolean") return;
    if (video.muted !== muted) {
      video.muted = muted;
    }
  }

  function updateAdaptiveRate(video) {
    if (!video || !settings.fastForwardAd) return;
    const now = Date.now();
    if (video.paused || video.ended) {
      stallSince = 0;
      return;
    }
    if (Math.abs(video.currentTime - lastProgressTime) > 0.05) {
      lastProgressTime = video.currentTime;
      stallSince = 0;
      return;
    }
    if (video.readyState < 3 && activeFastRate > 8) {
      if (stallSince === 0) {
        stallSince = now;
      } else if (now - stallSince >= STALL_STEPDOWN_MS) {
        activeFastRate = 8;
        stallSince = 0;
      }
    }
  }

  function setVideoRateSafe(video, rate, isAdSpeed) {
    if (!video || !Number.isFinite(rate) || rate <= 0) return;

    if (isAdSpeed) {
      if (video.readyState < 2) return;
      const targetRate = Math.min(rate, activeFastRate);
      if (Math.abs(video.playbackRate - targetRate) < 0.01) return;
      for (const candidate of C.AD_FAST_FORWARD_RATES) {
        if (candidate > targetRate) continue;
        try {
          video.playbackRate = candidate;
          return;
        } catch (_) {
          // Try next lower rate if browser rejects high playbackRate.
        }
      }
      return;
    }

    if (Math.abs(video.playbackRate - rate) < 0.01) return;
    try {
      video.playbackRate = rate;
    } catch (_) {
      // Ignore rate restoration failures on detached media.
    }
  }

  function resolveClickableTarget(el) {
    if (!el) return null;
    const closestBtn = el.closest('button, [role="button"], tp-yt-paper-button');
    return closestBtn || el;
  }

  function isInsideAdOnlyContainer(el) {
    if (!el || !el.closest) return false;
    return C.AD_ONLY_CONTAINER_SELECTORS.some((sel) => Boolean(el.closest(sel)));
  }

  function getVisibleButtonText(btn) {
    if (!btn) return "";
    const textEl = btn.querySelector?.(".ytp-skip-ad-button__text, .ytp-ad-skip-button-text");
    if (textEl) {
      const explicit = (textEl.innerText || textEl.textContent || "").trim();
      if (explicit) return explicit;
    }
    const rendered = typeof btn.innerText === "string" ? btn.innerText.trim() : "";
    if (rendered) return rendered;
    return (btn.textContent || "").trim();
  }

  function evaluateCandidateButton(btn, mode, allowCollapsedPlayer) {
    const meta = {
      strictSelectorMatched: mode === "strict",
      selectorMatched: mode === "container",
      inAdOnlyContainer: isInsideAdOnlyContainer(btn),
      text: getVisibleButtonText(btn),
      ariaLabel: btn.getAttribute("aria-label") || "",
      disabled: Boolean(btn.disabled),
      ariaDisabled: btn.getAttribute("aria-disabled"),
      ariaHidden: btn.getAttribute("aria-hidden"),
      visible: isElementVisible(btn, allowCollapsedPlayer),
      customKeywords: settings.customKeywords
    };
    return L.isSkipCandidateClickable(meta);
  }

  function queryAcrossRoots(searchRoot, selector) {
    const primary = searchRoot.querySelectorAll(selector);
    if (primary.length > 0 || searchRoot === document) {
      return primary;
    }
    return document.querySelectorAll(selector);
  }

  function findSkipButtons(player) {
    const searchRoot = player || document;
    const playerRect = player ? player.getBoundingClientRect() : null;
    const allowCollapsedPlayer =
      isYouTubeMusic() && (!playerRect || playerRect.width === 0 || playerRect.height === 0);

    const seen = new Set();
    const matches = [];

    function pushIfValid(rawEl, mode, matchedBy) {
      const btn = resolveClickableTarget(rawEl);
      if (!btn || seen.has(btn)) return;
      if (evaluateCandidateButton(btn, mode, allowCollapsedPlayer)) {
        seen.add(btn);
        matches.push({ btn, matchedBy });
      }
    }

    for (const selector of C.STRICT_SKIP_BUTTON_SELECTORS) {
      for (const rawEl of queryAcrossRoots(searchRoot, selector)) {
        pushIfValid(rawEl, "strict", selector);
      }
    }
    if (matches.length > 0) return matches;

    for (const selector of C.CONTAINER_SKIP_BUTTON_SELECTORS) {
      for (const rawEl of queryAcrossRoots(searchRoot, selector)) {
        pushIfValid(rawEl, "container", selector);
      }
    }
    if (matches.length > 0) return matches;

    for (const containerSel of C.AD_ONLY_CONTAINER_SELECTORS) {
      for (const container of document.querySelectorAll(containerSel)) {
        for (const btn of container.querySelectorAll('button, [role="button"], tp-yt-paper-button')) {
          pushIfValid(btn, "keyword", `ad-container:${containerSel}`);
        }
      }
    }
    if (matches.length > 0) return matches;

    for (const containerSel of C.AD_CONTAINER_SELECTORS) {
      for (const container of queryAcrossRoots(searchRoot, containerSel)) {
        for (const btn of container.querySelectorAll('button, [role="button"], tp-yt-paper-button')) {
          pushIfValid(btn, "keyword", `keyword:${containerSel}`);
        }
      }
    }

    return matches;
  }

  function dismissOverlayBanners(player) {
    const root = player || document;
    for (const selector of C.OVERLAY_CLOSE_SELECTORS) {
      const closeBtn = root.querySelector(selector);
      if (closeBtn && isElementVisible(closeBtn, false)) {
        closeBtn.click();
      }
    }
  }

  function recordSkipStatOnce(adSignature) {
    const now = Date.now();
    const sig = adSignature || String(Math.floor(now / 2000));
    if (sig === lastSkippedSig || L.isSignatureRefinement(lastSkippedSig, sig)) {
      if (lastSkippedSig && sig !== lastSkippedSig) {
        lastSkippedSig = L.mergeRefinedSignature(lastSkippedSig, sig);
      }
      return;
    }
    lastSkippedSig = sig;
    sendMessageSafe({
      type: C.MESSAGE_TYPES.RECORD_STAT,
      kind: "skip"
    });
  }

  function tryClickSkip(player, adSignature) {
    if (!settings.enabled || !settings.autoSkip) return false;

    const candidates = findSkipButtons(player);
    if (candidates.length === 0) {
      if (!lastDebugStatus.startsWith("seeked") && !lastDebugStatus.startsWith("clicked:")) {
        lastDebugStatus = "waiting-skip-button";
      }
      return false;
    }

    // Prefer the most recently rendered button when multiple skip nodes briefly coexist.
    const found = candidates[candidates.length - 1];
    const now = Date.now();
    if (found.btn === lastClickedBtn && now - lastSkipAt < SKIP_COOLDOWN_MS) {
      return false;
    }

    lastSkipAt = now;
    if (found.btn !== lastClickedBtn || firstSkipClickAt === 0) {
      firstSkipClickAt = now;
    }
    lastClickedBtn = found.btn;
    found.btn.click();

    const sig = adSignature || String(Math.floor(now / 2000));
    const btnLabel =
      L.normalizeText(getVisibleButtonText(found.btn)) ||
      L.normalizeText(found.btn.getAttribute("aria-label") || "") ||
      found.matchedBy;

    lastDebugStatus = `clicked:${found.matchedBy}`;
    saveLastLog(`Klik "${btnLabel}" dikirim`);

    if (sig !== lastDebugClickSig) {
      lastDebugClickSig = sig;
      console.info("[Senyap] click skip", {
        matchedBy: found.matchedBy,
        label: btnLabel
      });
    }

    recordSkipStatOnce(sig);
    return true;
  }

  function getBufferedRanges(video) {
    const ranges = [];
    if (!video || !video.buffered) return ranges;
    for (let i = 0; i < video.buffered.length; i += 1) {
      ranges.push({
        start: video.buffered.start(i),
        end: video.buffered.end(i)
      });
    }
    return ranges;
  }

  function hasVisibleAdUi(player) {
    if (!player) return false;
    for (const sel of C.AD_OVERLAY_SELECTORS) {
      const el = player.querySelector(sel);
      if (el && isElementVisible(el, isYouTubeMusic())) {
        return true;
      }
    }
    const skipOrBadge = player.querySelector(
      ".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-simple-ad-badge, .ytp-ad-badge, .ytp-ad-visit-advertiser-button"
    );
    return Boolean(skipOrBadge);
  }

  function trySafeBufferedSeek(player, video, adSignature) {
    if (!settings.enabled || !settings.fastForwardAd || !video) return false;

    const now = Date.now();
    // Give YouTube a short window after the first skip-button click to honor it before seeking.
    if (firstSkipClickAt > 0 && now - firstSkipClickAt < CLICK_GRACE_BEFORE_SEEK_MS) {
      return false;
    }

    const isAdInterrupting = Boolean(
      player &&
        (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting"))
    );

    const bufferedRanges = getBufferedRanges(video);
    const target = L.computeAdSeekTarget({
      isAdInterrupting,
      hasAdUi: hasVisibleAdUi(player),
      readyState: video.readyState,
      seeking: video.seeking,
      paused: video.paused,
      ended: video.ended,
      currentTime: video.currentTime,
      duration: video.duration,
      bufferedRanges,
      adRemainingSeconds: getAdRemainingSeconds(player),
      lastMainDuration,
      adEntryMediaTime,
      allowDirectEndSeek: !directEndSeekTried
    });

    if (target === null) return false;

    const sig = adSignature || "__ad__";
    if (sig === lastSeekSig && now - lastSeekAt < SEEK_COOLDOWN_MS) {
      return false;
    }

    const jumpedOutsideBuffer =
      bufferedRanges.length === 0 || target > bufferedRanges[bufferedRanges.length - 1].end + 0.1;
    if (jumpedOutsideBuffer) {
      directEndSeekTried = true;
    }

    lastSeekAt = now;
    lastSeekSig = sig;

    try {
      video.currentTime = target;
      lastDebugStatus = "seeked";
      saveLastLog(`Lompat durasi iklan (${target.toFixed(1)}s)`);
      console.info("[Senyap] buffered seek", {
        target: target.toFixed(2),
        direct: jumpedOutsideBuffer
      });
      recordSkipStatOnce(sig);
      return true;
    } catch (_) {
      return false;
    }
  }

  function clearPendingUnmute() {
    if (unmuteTimer !== null) {
      clearTimeout(unmuteTimer);
      unmuteTimer = null;
    }
  }

  function applyMitigation(isAdNow, player, video, adSignature) {
    const outcome = controller.step({
      isAdPresent: isAdNow,
      mediaMuted: video ? video.muted : false,
      mediaPlaybackRate: video ? video.playbackRate : 1,
      fallbackNormalAudio: lastNormalAudio,
      settings,
      adSignature
    });

    if (video) {
      if (outcome.setMuted !== null) {
        setVideoMutedSafe(video, outcome.setMuted);
      }
      if (outcome.setPlaybackRate !== null) {
        const applyingAdSpeed = Boolean(outcome.adActive && settings.fastForwardAd);
        setVideoRateSafe(video, outcome.setPlaybackRate, applyingAdSpeed);
      }
    }

    if (outcome.newAdUnit && outcome.mutedByBot) {
      sendMessageSafe({
        type: C.MESSAGE_TYPES.RECORD_STAT,
        kind: "mute"
      });
      if (!lastDebugStatus.startsWith("clicked:") && lastDebugStatus !== "seeked") {
        saveLastLog("Iklan dibisukan, menunggu tombol skip");
      }
    }

    if (outcome.adActive && settings.autoMute) {
      reportTabState(true);
    } else if (outcome.adExited || !settings.enabled || !settings.autoMute) {
      reportTabState(false);
    }
  }

  function resetAdUnitTracking(video) {
    lastClickedBtn = null;
    lastSkipAt = 0;
    firstSkipClickAt = 0;
    lastSeekSig = "";
    lastSeekAt = 0;
    directEndSeekTried = false;
    adEntryMediaTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    activeFastRate = C.AD_FAST_FORWARD_RATES[0];
    stallSince = 0;
    lastProgressTime = -1;
    lastDebugStatus = "waiting-skip-button";
  }

  function evaluatePlayer() {
    if (isDisposed) return;
    if (!isExtensionAlive()) {
      cleanup();
      return;
    }
    if (isEvaluating) return;
    isEvaluating = true;

    try {
      const player = getPlayerElement();
      const video = getVideoElement(player);

      if (player !== observedPlayer || video !== observedVideo) {
        attachPlayerListeners(player, video);
      }

      if (!settings.enabled) {
        clearPendingUnmute();
        if (controller.isActive()) {
          applyMitigation(false, player, video, "");
        }
        lastDebugStatus = "disabled";
        reportTabState(false);
        return;
      }

      if (settings.autoSkip) {
        dismissOverlayBanners(player);
      }

      const adPresent = isAdCurrentlyPlaying(player, video);

      if (adPresent) {
        clearPendingUnmute();
        const rawAdSig = getAdSignature(player, video);
        if (rawAdSig && rawAdSig !== lastAdSig) {
          if (lastAdSig && L.isSignatureRefinement(lastAdSig, rawAdSig)) {
            const merged = L.mergeRefinedSignature(lastAdSig, rawAdSig);
            if (lastSkippedSig === lastAdSig) lastSkippedSig = merged;
            if (lastSeekSig === lastAdSig) lastSeekSig = merged;
            if (lastDebugClickSig === lastAdSig) lastDebugClickSig = merged;
            lastAdSig = merged;
          } else {
            lastAdSig = rawAdSig;
            resetAdUnitTracking(video);
          }
        }
        const activeSig = lastAdSig || rawAdSig;
        updateAdaptiveRate(video);
        applyMitigation(true, player, video, activeSig);
        tryClickSkip(player, activeSig);
        trySafeBufferedSeek(player, video, activeSig);
        return;
      }

      lastDebugStatus = "idle";

      if (controller.isActive()) {
        // Restore normal playback speed immediately so main content never plays fast-forwarded.
        const saved = controller.getSavedAudio();
        if (video && saved) {
          setVideoRateSafe(video, saved.playbackRate, false);
        }

        if (unmuteTimer === null) {
          unmuteTimer = setTimeout(() => {
            unmuteTimer = null;
            if (isDisposed) return;
            const latestPlayer = getPlayerElement();
            const latestVideo = getVideoElement(latestPlayer);
            if (!isAdCurrentlyPlaying(latestPlayer, latestVideo)) {
              lastAdSig = "";
              lastSkippedSig = "";
              lastDebugClickSig = "";
              resetAdUnitTracking();
              lastDebugStatus = "idle";
              applyMitigation(false, latestPlayer, latestVideo, "");
            }
          }, UNMUTE_GRACE_MS);
        }
      } else {
        if (video) {
          if (Number.isFinite(video.duration) && video.duration > 1) {
            lastMainDuration = video.duration;
          }
          if (video.readyState >= 1 && video.playbackRate <= C.MAX_NORMAL_PLAYBACK_RATE) {
            lastNormalAudio = {
              muted: Boolean(video.muted),
              playbackRate: video.playbackRate > 0 ? video.playbackRate : 1
            };
          }
        }
        reportTabState(false);
      }
    } finally {
      isEvaluating = false;
    }
  }

  function onVideoVolumeOrRateChange() {
    if (isDisposed || !settings.enabled || !controller.isActive()) return;
    const player = getPlayerElement();
    const video = getVideoElement(player);
    if (!video || !isAdCurrentlyPlaying(player, video)) return;

    if (settings.autoMute && !video.muted) {
      setVideoMutedSafe(video, true);
    }
    if (settings.fastForwardAd && video.playbackRate < 2) {
      setVideoRateSafe(video, activeFastRate, true);
    }
  }

  function onVideoTimeUpdate() {
    if (isDisposed || !settings.enabled || !controller.isActive()) return;
    evaluatePlayer();
  }

  function detachVideoListeners(video) {
    if (!video) return;
    video.removeEventListener("volumechange", onVideoVolumeOrRateChange);
    video.removeEventListener("ratechange", onVideoVolumeOrRateChange);
    video.removeEventListener("timeupdate", onVideoTimeUpdate);
    video.removeEventListener("play", evaluatePlayer);
    video.removeEventListener("playing", evaluatePlayer);
    video.removeEventListener("canplay", evaluatePlayer);
    video.removeEventListener("loadedmetadata", evaluatePlayer);
    video.removeEventListener("durationchange", evaluatePlayer);
    video.removeEventListener("ended", evaluatePlayer);
  }

  function attachPlayerListeners(player, video) {
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }

    if (observedVideo && observedVideo !== video) {
      detachVideoListeners(observedVideo);
    }

    observedPlayer = player;
    observedVideo = video;

    if (player) {
      playerObserver = new MutationObserver(() => {
        evaluatePlayer();
      });
      playerObserver.observe(player, {
        attributes: true,
        attributeFilter: ["class", "style", "disabled", "aria-disabled", "aria-hidden", "hidden"],
        childList: true,
        subtree: true
      });
    }

    if (video) {
      video.addEventListener("volumechange", onVideoVolumeOrRateChange);
      video.addEventListener("ratechange", onVideoVolumeOrRateChange);
      video.addEventListener("timeupdate", onVideoTimeUpdate);
      video.addEventListener("play", evaluatePlayer);
      video.addEventListener("playing", evaluatePlayer);
      video.addEventListener("canplay", evaluatePlayer);
      video.addEventListener("loadedmetadata", evaluatePlayer);
      video.addEventListener("durationchange", evaluatePlayer);
      video.addEventListener("ended", evaluatePlayer);
    }
  }

  function loadSettings() {
    try {
      chrome.storage.local.get([C.STORAGE_KEYS.SETTINGS], (res) => {
        if (chrome.runtime.lastError) return;
        settings = L.sanitizeSettings(res[C.STORAGE_KEYS.SETTINGS]);
        evaluatePlayer();
      });
    } catch (_) {
      // Ignore storage access failures during unload.
    }
  }

  function onNavigate() {
    lastAdSig = "";
    lastSkippedSig = "";
    lastDebugClickSig = "";
    lastMainDuration = null;
    resetAdUnitTracking();
    lastDebugStatus = "idle";
    evaluatePlayer();
  }

  function initObservers() {
    const target = document.body || document.documentElement;
    if (target && !rootObserver) {
      rootObserver = new MutationObserver(() => {
        if (!observedPlayer || !observedPlayer.isConnected || !observedVideo || !observedVideo.isConnected) {
          evaluatePlayer();
        }
      });
      rootObserver.observe(target, { childList: true, subtree: true });
    }

    window.addEventListener("yt-navigate-finish", onNavigate);
    window.addEventListener("yt-page-data-updated", evaluatePlayer);

    heartbeatId = setInterval(evaluatePlayer, HEARTBEAT_MS);
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[C.STORAGE_KEYS.SETTINGS]) {
      settings = L.sanitizeSettings(changes[C.STORAGE_KEYS.SETTINGS].newValue);
      evaluatePlayer();
    }
    if (changes[C.STORAGE_KEYS.LAST_LOG] && changes[C.STORAGE_KEYS.LAST_LOG].newValue === null) {
      lastSavedLogText = "";
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== C.MESSAGE_TYPES.GET_STATUS) return false;

    const player = getPlayerElement();
    const video = getVideoElement(player);
    const adActive = isAdCurrentlyPlaying(player, video);

    sendResponse({
      host: location.hostname,
      playerDetected: Boolean(player || video),
      adActive,
      mutedByBot: Boolean(settings.enabled && settings.autoMute && adActive),
      fastForwardActive: Boolean(settings.enabled && settings.fastForwardAd && adActive),
      debugStatus: lastDebugStatus
    });
    return false;
  });

  loadSettings();
  initObservers();
  evaluatePlayer();
})();
