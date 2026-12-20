// Launch Chromium for the scripts. Uses Playwright's own build; if that cannot start (not installed, or blocked
// by the host), falls back to PARTPING_CHROME or another installed Chrome for Testing under ms-playwright.
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

function candidates() {
  const out = [];
  if (process.env.PARTPING_CHROME) out.push(process.env.PARTPING_CHROME);
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "ms-playwright"), join(homedir(), ".cache", "ms-playwright"), join(homedir(), "Library", "Caches", "ms-playwright")].filter(Boolean);
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const d of dirs) {
      for (const rel of [["chrome-win64", "chrome.exe"], ["chrome-win", "chrome.exe"], ["chrome-linux64", "chrome"], ["chrome-linux", "chrome"], ["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"]]) {
        const p = join(root, d, ...rel);
        if (existsSync(p)) out.push(p);
      }
    }
  }
  return out;
}

export async function launch() {
  try {
    return await chromium.launch({ args: GL_ARGS });
  } catch (first) {
    for (const executablePath of candidates()) {
      try {
        return await chromium.launch({ executablePath, args: GL_ARGS });
      } catch {
        /* try the next one */
      }
    }
    throw first;
  }
}
