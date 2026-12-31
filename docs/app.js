(function () {
  "use strict";

  const copyBtn = document.getElementById("btn-copy-url");
  const urlCodeEl = document.getElementById("extensions-url");
  const diagramUrlEl = document.getElementById("diagram-url-text");
  const copyFeedbackEl = document.getElementById("copy-feedback");
  const browserTabs = Array.from(document.querySelectorAll(".browser-tab"));

  const downloadBtn = document.getElementById("btn-download");
  const downloadLabelEl = document.getElementById("btn-download-label");
  const releaseMetaEl = document.getElementById("release-meta");
  const zipFilenameEl = document.getElementById("zip-filename");
  const diagramZipEl = document.getElementById("diagram-zip-text");
  const repoLinkEl = document.getElementById("repo-link");
  const footerRepoLinkEl = document.getElementById("footer-repo-link");

  let activeExtensionsUrl = "chrome://extensions";
  let copyTimer = null;

  function setBrowser(tab) {
    activeExtensionsUrl = tab.dataset.url || "chrome://extensions";
    for (const item of browserTabs) {
      const selected = item === tab;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-selected", String(selected));
    }
    if (urlCodeEl) urlCodeEl.textContent = activeExtensionsUrl;
    if (diagramUrlEl) diagramUrlEl.textContent = activeExtensionsUrl;
    if (copyFeedbackEl) copyFeedbackEl.textContent = "";
  }

  for (const tab of browserTabs) {
    tab.addEventListener("click", () => setBrowser(tab));
  }

  async function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fallback below for non-HTTPS / restricted clipboard contexts.
      }
    }

    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(helper);
    return ok;
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const ok = await copyText(activeExtensionsUrl);
      if (copyTimer) clearTimeout(copyTimer);

      if (ok) {
        copyBtn.textContent = "Tersalin";
        copyBtn.classList.add("is-copied");
        if (copyFeedbackEl) {
          copyFeedbackEl.textContent = `Alamat ${activeExtensionsUrl} tersalin. Tempel di address bar lalu tekan Enter.`;
        }
      } else if (copyFeedbackEl) {
        copyFeedbackEl.textContent = `Salin manual alamat ini: ${activeExtensionsUrl}`;
      }

      copyTimer = setTimeout(() => {
        copyBtn.textContent = "Salin alamat";
        copyBtn.classList.remove("is-copied");
      }, 2200);
    });
  }

  function detectGitHubRepo() {
    const meta = document.querySelector('meta[name="senyap-repo"]');
    const configured = meta ? meta.getAttribute("content").trim() : "";
    if (configured && configured.includes("/")) {
      return configured.replace(/^\/+|\/+$/g, "");
    }

    const host = window.location.hostname || "";
    if (host.endsWith(".github.io")) {
      const owner = host.slice(0, -".github.io".length);
      const segments = (window.location.pathname || "").split("/").filter(Boolean);
      if (owner && segments.length > 0) {
        return `${owner}/${segments[0]}`;
      }
    }

    return null;
  }

  function formatKilobytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  async function hydrateReleaseLinks() {
    const repo = detectGitHubRepo();
    if (!repo) return;

    const repoUrl = `https://github.com/${repo}`;
    const latestDirectUrl = `${repoUrl}/releases/latest/download/senyap-latest.zip`;
    const mainArchiveUrl = `${repoUrl}/archive/refs/heads/main.zip`;

    if (repoLinkEl) repoLinkEl.href = repoUrl;
    if (footerRepoLinkEl) footerRepoLinkEl.href = repoUrl;
    if (downloadBtn) downloadBtn.href = latestDirectUrl;

    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json" }
      });

      if (!res.ok) {
        if (downloadBtn) downloadBtn.href = mainArchiveUrl;
        return;
      }

      const release = await res.json();
      const assets = Array.isArray(release.assets) ? release.assets : [];
      const versionedZip = assets.find((a) => /^senyap-v.*\.zip$/i.test(a.name || ""));
      const anyZip = versionedZip || assets.find((a) => /\.zip$/i.test(a.name || ""));

      if (anyZip && anyZip.browser_download_url) {
        if (downloadBtn) downloadBtn.href = anyZip.browser_download_url;
        if (zipFilenameEl && anyZip.name) zipFilenameEl.textContent = anyZip.name;
        if (diagramZipEl && anyZip.name) diagramZipEl.textContent = anyZip.name;

        const tag = release.tag_name ? release.tag_name.replace(/^v/i, "") : "1.1.0";
        const sizeLabel = formatKilobytes(anyZip.size);
        if (downloadLabelEl) {
          downloadLabelEl.textContent = `Download Senyap v${tag}`;
        }
        if (releaseMetaEl) {
          releaseMetaEl.textContent = sizeLabel
            ? `Versi ${tag} (${sizeLabel}), gratis tanpa daftar. Berjalan lokal tanpa pelacak.`
            : `Versi ${tag}, gratis tanpa daftar. Berjalan lokal tanpa pelacak.`;
        }
      } else {
        if (downloadBtn) downloadBtn.href = release.zipball_url || mainArchiveUrl;
      }
    } catch {
      // Keep direct latest download link if offline or API rate-limited.
    }
  }

  hydrateReleaseLinks();
})();
