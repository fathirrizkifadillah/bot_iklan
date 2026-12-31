"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

if (manifest.manifest_version !== 3) {
  throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
}

const referencedFiles = new Set([
  manifest.background.service_worker,
  manifest.action.default_popup,
  "welcome/welcome.html",
  "welcome/welcome.css",
  "welcome/welcome.js",
  "docs/index.html",
  "docs/style.css",
  "docs/app.js",
  "docs/popup-preview.png",
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
  ...(manifest.content_scripts || []).flatMap((entry) => entry.js || [])
]);

for (const relPath of referencedFiles) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required project file: ${relPath}`);
  }
}

const jsFiles = [
  "shared/constants.js",
  "shared/ad-logic.js",
  "content/content.js",
  "background/service-worker.js",
  "popup/popup.js",
  "welcome/welcome.js",
  "docs/app.js",
  "scripts/verify.js",
  "scripts/pack.js",
  "tests/ad-logic.test.js"
];

for (const relPath of jsFiles) {
  execFileSync(process.execPath, ["--check", path.join(root, relPath)], { stdio: "inherit" });
}

console.log(`Manifest V3 v${manifest.version} valid (${referencedFiles.size} assets verified, ${jsFiles.length} JS files checked).`);
