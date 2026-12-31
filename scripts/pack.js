"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const distDir = path.join(root, "dist");
const stageDir = path.join(distDir, "senyap");
const zipPath = path.join(distDir, `senyap-v${manifest.version}.zip`);

const includeEntries = [
  "manifest.json",
  "background",
  "content",
  "icons",
  "popup",
  "shared",
  "welcome"
];

fs.rmSync(stageDir, { recursive: true, force: true });
fs.rmSync(zipPath, { force: true });
fs.mkdirSync(stageDir, { recursive: true });

for (const entry of includeEntries) {
  fs.cpSync(path.join(root, entry), path.join(stageDir, entry), { recursive: true });
}

if (process.platform === "win32") {
  execFileSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${zipPath}' -Force`
    ],
    { stdio: "inherit" }
  );
} else {
  execFileSync("zip", ["-rq", zipPath, "."], { cwd: stageDir, stdio: "inherit" });
}

fs.rmSync(stageDir, { recursive: true, force: true });
console.log(`Packed release archive: ${path.relative(root, zipPath)}`);
