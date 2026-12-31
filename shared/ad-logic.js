(function (root) {
  "use strict";

  const constants =
    typeof module !== "undefined" && module.exports
      ? require("./constants.js")
      : root.SenyapConstants;

  const BOUNDARY_CHARS = "[\\s.,!?:;•·|›»()\\[\\]\\-]";

  function normalizeText(value) {
    if (typeof value !== "string") return "";
    return value.replace(/\s+/g, " ").trim().toLowerCase();
  }

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const customKeywords = Array.isArray(src.customKeywords)
      ? Array.from(
          new Set(
            src.customKeywords
              .map((kw) => normalizeText(kw))
              .filter((kw) => kw.length >= 2 && kw.length <= 40)
          )
        ).slice(0, 20)
      : [];

    return {
      enabled: typeof src.enabled === "boolean" ? src.enabled : constants.DEFAULT_SETTINGS.enabled,
      autoSkip: typeof src.autoSkip === "boolean" ? src.autoSkip : constants.DEFAULT_SETTINGS.autoSkip,
      autoMute: typeof src.autoMute === "boolean" ? src.autoMute : constants.DEFAULT_SETTINGS.autoMute,
      fastForwardAd:
        typeof src.fastForwardAd === "boolean"
          ? src.fastForwardAd
          : constants.DEFAULT_SETTINGS.fastForwardAd,
      customKeywords
    };
  }

  function sanitizeStats(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const skipped = Number.isFinite(src.skipped) && src.skipped >= 0 ? Math.floor(src.skipped) : 0;
    const muted = Number.isFinite(src.muted) && src.muted >= 0 ? Math.floor(src.muted) : 0;
    return { skipped, muted };
  }

  function isCountdownText(text) {
    const normalized = normalizeText(text);
    if (!normalized) return false;

    if (/^\d+$/.test(normalized)) return true;
    if (/^\d+:\d{2}$/.test(normalized)) return true;
    if (/^\d+\s*(s|sec|secs|dtk|detik)\.?$/.test(normalized)) return true;
    if (/\b(in|dalam)\s*\d+\b/.test(normalized)) return true;
    if (/^(skip|lewati)\s*\d+$/.test(normalized)) return true;

    return false;
  }

  function isExcludedPhrase(text) {
    const normalized = normalizeText(text);
    if (!normalized) return false;
    return constants.EXCLUDED_PHRASES.some((phrase) => normalized.includes(phrase));
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function matchesSingleKeyword(normalizedText, keyword) {
    if (!normalizedText || !keyword) return false;
    if (normalizedText === keyword) return true;
    const boundary = new RegExp(`(^|${BOUNDARY_CHARS})${escapeRegExp(keyword)}(${BOUNDARY_CHARS}|$)`, "i");
    return boundary.test(normalizedText);
  }

  function matchesSkipKeyword(text, customKeywords = [], includeAdNext = false) {
    const normalized = normalizeText(text);
    if (!normalized) return false;
    if (isCountdownText(normalized) || isExcludedPhrase(normalized)) return false;

    for (const kw of constants.BUILTIN_SKIP_KEYWORDS) {
      if (matchesSingleKeyword(normalized, kw)) {
        return true;
      }
    }

    if (includeAdNext) {
      for (const kw of constants.AD_ONLY_NEXT_KEYWORDS) {
        if (matchesSingleKeyword(normalized, kw)) {
          return true;
        }
      }
    }

    if (Array.isArray(customKeywords)) {
      for (const rawKw of customKeywords) {
        const kw = normalizeText(rawKw);
        if (kw.length >= 2 && matchesSingleKeyword(normalized, kw)) {
          return true;
        }
      }
    }

    return false;
  }

  function isSkipCandidateClickable(meta) {
    if (!meta || typeof meta !== "object") return false;
    if (meta.disabled === true || meta.ariaDisabled === "true") return false;
    if (meta.ariaHidden === "true" || meta.visible === false) return false;

    const text = normalizeText(meta.text);
    const ariaLabel = normalizeText(meta.ariaLabel);
    const combined = normalizeText(`${text} ${ariaLabel}`);

    if (isCountdownText(text) || (!text && isCountdownText(ariaLabel))) return false;
    if (isExcludedPhrase(combined)) return false;

    const allowAdNext = Boolean(meta.inAdOnlyContainer);

    if (meta.strictSelectorMatched) {
      if (!combined) return true;
      if (
        matchesSkipKeyword(text, meta.customKeywords, allowAdNext) ||
        matchesSkipKeyword(ariaLabel, meta.customKeywords, allowAdNext)
      ) {
        return true;
      }
      return !/\d/.test(combined);
    }

    if (meta.selectorMatched) {
      if (
        matchesSkipKeyword(text, meta.customKeywords, allowAdNext) ||
        matchesSkipKeyword(ariaLabel, meta.customKeywords, allowAdNext)
      ) {
        return true;
      }
      return false;
    }

    return (
      matchesSkipKeyword(text, meta.customKeywords, allowAdNext) ||
      matchesSkipKeyword(ariaLabel, meta.customKeywords, allowAdNext)
    );
  }

  function parseDurationLabelToSeconds(label) {
    const normalized = normalizeText(label);
    if (!normalized) return null;

    const hhmmss = normalized.match(/\b(\d{1,2}):(\d{2}):(\d{2})\b/);
    if (hhmmss) {
      return Number(hhmmss[1]) * 3600 + Number(hhmmss[2]) * 60 + Number(hhmmss[3]);
    }

    const mmss = normalized.match(/\b(\d{1,2}):(\d{2})\b/);
    if (mmss) {
      return Number(mmss[1]) * 60 + Number(mmss[2]);
    }

    const secOnly = normalized.match(/^\d+$/);
    if (secOnly) {
      return Number(secOnly[0]);
    }

    return null;
  }

  function extractAdPodLabel(text) {
    const normalized = normalizeText(text);
    if (!normalized) return "";

    const ofMatch = normalized.match(/\b(\d+)\s*(of|dari)\s*(\d+)\b/);
    if (ofMatch) {
      return `${ofMatch[1]}/${ofMatch[3]}`;
    }

    const slashMatch = normalized.match(/\b(\d+)\s*\/\s*(\d+)\b/);
    if (slashMatch) {
      return `${slashMatch[1]}/${slashMatch[2]}`;
    }

    return "";
  }

  function buildStableAdSignature(meta) {
    if (!meta || typeof meta !== "object") return "video||0|";
    const kind = typeof meta.kind === "string" && meta.kind ? meta.kind : "video";
    const pod = extractAdPodLabel(meta.podText || "");
    const advertiser = normalizeText(meta.advertiser || "").slice(0, 40);
    const duration =
      Number.isFinite(meta.duration) && meta.duration > 0 ? String(Math.round(meta.duration)) : "0";
    const srcHint = typeof meta.srcHint === "string" ? meta.srcHint.slice(-24) : "";
    return `${kind}|${pod}|${advertiser}|${duration}|${srcHint}`;
  }

  function isTimeBuffered(bufferedRanges, timeSeconds) {
    if (!Array.isArray(bufferedRanges) || bufferedRanges.length === 0) return false;
    for (const range of bufferedRanges) {
      if (!range || !Number.isFinite(range.start) || !Number.isFinite(range.end)) continue;
      if (timeSeconds >= range.start - 0.05 && timeSeconds <= range.end + 0.05) {
        return true;
      }
    }
    return false;
  }

  function getMaxBufferedEnd(bufferedRanges) {
    if (!Array.isArray(bufferedRanges) || bufferedRanges.length === 0) return null;
    let maxEnd = null;
    for (const range of bufferedRanges) {
      if (!range || !Number.isFinite(range.end)) continue;
      if (maxEnd === null || range.end > maxEnd) {
        maxEnd = range.end;
      }
    }
    return maxEnd;
  }

  function computeAdSeekTarget(input) {
    if (!input || typeof input !== "object") return null;
    const {
      isAdInterrupting,
      hasAdUi = false,
      readyState = 0,
      seeking = false,
      paused = false,
      ended = false,
      currentTime,
      duration,
      bufferedRanges = [],
      adRemainingSeconds = null,
      lastMainDuration = null,
      adEntryMediaTime = 0,
      allowDirectEndSeek = false,
      minElapsedSeconds = 5.6
    } = input;

    if (!isAdInterrupting || ended || paused || seeking) return null;
    if (!Number.isFinite(readyState) || readyState < 2) return null;
    if (!Number.isFinite(duration) || duration <= 1.2 || duration > 7200) return null;
    if (!Number.isFinite(currentTime) || currentTime < minElapsedSeconds) return null;

    if (lastMainDuration !== null && Math.abs(duration - lastMainDuration) <= 2) {
      return null;
    }

    const remainingMedia = duration - currentTime;
    if (remainingMedia <= 0.45) return null;

    const hasRemainingBadge = Number.isFinite(adRemainingSeconds) && adRemainingSeconds >= 0;
    if (hasRemainingBadge) {
      // SSAI guard: in stitched streams, media remaining vastly exceeds ad countdown.
      if (remainingMedia > adRemainingSeconds + 15) {
        return null;
      }
    } else if (duration > 300 && lastMainDuration === null) {
      // Modern YouTube UI often omits .ytp-ad-duration-remaining on pre-roll ads.
      // Allow long standalone pre-roll ads only when ad UI is visible and the stream started near 0s.
      const startedNearZero = Number.isFinite(adEntryMediaTime) && adEntryMediaTime < 15;
      if (!hasAdUi || !startedNearZero) {
        return null;
      }
    }

    const nearEndTarget = Math.max(currentTime, duration - 0.2);
    if (isTimeBuffered(bufferedRanges, nearEndTarget)) {
      return nearEndTarget;
    }

    // For long standalone ads (> 40s, e.g. 9-minute pre-roll ads), jump straight near the end once
    // so MSE only fetches the final chunk instead of crawling through dozens of buffered hops.
    if (allowDirectEndSeek && duration > 40 && nearEndTarget - currentTime >= 10) {
      return nearEndTarget;
    }

    const maxBufferedEnd = getMaxBufferedEnd(bufferedRanges);
    if (maxBufferedEnd !== null) {
      const safeHop = Math.min(nearEndTarget, maxBufferedEnd - 0.25);
      if (safeHop - currentTime >= 1.5) {
        return safeHop;
      }
    }

    return null;
  }

  function isSignatureRefinement(prevSig, nextSig) {
    if (!prevSig || !nextSig || prevSig === nextSig) return false;
    const prevParts = prevSig.split("|");
    const nextParts = nextSig.split("|");
    if (prevParts.length !== 5 || nextParts.length !== 5) return false;

    const [pKind, pPod, pAdv, pDur, pSrc] = prevParts;
    const [nKind, nPod, nAdv, nDur, nSrc] = nextParts;

    if (pKind !== nKind) return false;
    if (pPod && nPod && pPod !== nPod) return false;
    if (pAdv && nAdv && pAdv !== nAdv) return false;
    if (pDur !== "0" && nDur !== "0" && Math.abs(Number(pDur) - Number(nDur)) > 1) {
      return false;
    }
    if (pDur !== "0" && nDur !== "0" && pSrc && nSrc && pSrc !== nSrc) {
      return false;
    }

    // Same ad unit hydrating metadata/overlays or briefly unmounting overlay text.
    return true;
  }

  function mergeRefinedSignature(prevSig, nextSig) {
    if (!prevSig) return nextSig || "";
    if (!nextSig) return prevSig;
    const p = prevSig.split("|");
    const n = nextSig.split("|");
    if (p.length !== 5 || n.length !== 5) return nextSig;
    return [
      n[0] || p[0],
      n[1] || p[1],
      n[2] || p[2],
      n[3] !== "0" ? n[3] : p[3],
      n[4] || p[4]
    ].join("|");
  }

  function sanitizeNormalRate(rate, fallback = 1) {
    const maxRate = constants.MAX_NORMAL_PLAYBACK_RATE || 4;
    if (Number.isFinite(rate) && rate > 0 && rate <= maxRate) {
      return rate;
    }
    return Number.isFinite(fallback) && fallback > 0 && fallback <= maxRate ? fallback : 1;
  }

  function createAdSessionController() {
    let adActive = false;
    let savedAudio = null;
    let lastAdSignature = null;

    function reset() {
      adActive = false;
      savedAudio = null;
      lastAdSignature = null;
    }

    function step(input) {
      const {
        isAdPresent,
        mediaMuted,
        mediaPlaybackRate,
        fallbackNormalAudio = null,
        settings,
        adSignature = ""
      } = input;

      const activeSettings = sanitizeSettings(settings);
      const result = {
        adActive: false,
        adEntered: false,
        adExited: false,
        newAdUnit: false,
        mutedByBot: false,
        setMuted: null,
        setPlaybackRate: null
      };

      const shouldMitigate = Boolean(isAdPresent && activeSettings.enabled);

      if (shouldMitigate) {
        if (!adActive) {
          adActive = true;
          lastAdSignature = adSignature || "__ad__";
          const fallbackRate = fallbackNormalAudio ? fallbackNormalAudio.playbackRate : 1;
          const isRateLikelyFromAd =
            Number.isFinite(mediaPlaybackRate) &&
            mediaPlaybackRate > (constants.MAX_NORMAL_PLAYBACK_RATE || 4);
          const normalMuted =
            isRateLikelyFromAd && fallbackNormalAudio
              ? Boolean(fallbackNormalAudio.muted)
              : Boolean(mediaMuted);
          savedAudio = {
            muted: normalMuted,
            playbackRate: sanitizeNormalRate(mediaPlaybackRate, fallbackRate)
          };
          result.adEntered = true;
          result.newAdUnit = true;
        } else if (adSignature && adSignature !== lastAdSignature) {
          const refinement = isSignatureRefinement(lastAdSignature, adSignature);
          if (refinement) {
            lastAdSignature = mergeRefinedSignature(lastAdSignature, adSignature);
          } else {
            lastAdSignature = adSignature;
            result.newAdUnit = true;
          }
        }

        result.adActive = true;

        if (activeSettings.autoMute) {
          result.setMuted = true;
          result.mutedByBot = Boolean(savedAudio && !savedAudio.muted);
        } else if (savedAudio) {
          result.setMuted = savedAudio.muted;
        }

        if (activeSettings.fastForwardAd) {
          result.setPlaybackRate = constants.AD_FAST_FORWARD_RATES[0];
        } else if (savedAudio) {
          result.setPlaybackRate = savedAudio.playbackRate;
        }

        return result;
      }

      if (adActive) {
        adActive = false;
        result.adExited = true;
        if (savedAudio) {
          result.setMuted = savedAudio.muted;
          result.setPlaybackRate = savedAudio.playbackRate;
        }
        savedAudio = null;
        lastAdSignature = null;
      }

      return result;
    }

    return {
      step,
      reset,
      isActive: () => adActive,
      getSavedAudio: () => (savedAudio ? { ...savedAudio } : null)
    };
  }

  const api = {
    normalizeText,
    sanitizeSettings,
    sanitizeStats,
    isCountdownText,
    isExcludedPhrase,
    matchesSkipKeyword,
    isSkipCandidateClickable,
    parseDurationLabelToSeconds,
    extractAdPodLabel,
    buildStableAdSignature,
    isSignatureRefinement,
    mergeRefinedSignature,
    computeAdSeekTarget,
    createAdSessionController
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SenyapLogic = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
