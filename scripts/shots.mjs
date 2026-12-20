// Playwright screenshots of every page: node scripts/shots.mjs [tag] [--base http://localhost:5173] [--widths 1440,820,390]
// Creates a demo request (Hingna, 6205 2RS) through the API first so the request pages have content.
// Prints console errors and failed or outside requests per page.
import { launch } from "./browser.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const tag = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--"))) ?? "latest";
const base = opt("base", "http://localhost:5173");
const widths = opt("widths", "1440").split(",").map(Number);
const only = opt("only", "");
const outDir = join("docs", "shots", tag);
mkdirSync(outDir, { recursive: true });

const IST = 5.5 * 3600000;
const dayStart = (t) => Math.floor((t + IST) / 86400000) * 86400000 - IST;

async function json(path, body) {
  const res = await fetch(base + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function demoRequest() {
  const meta = await json("/api/meta");
  const now = meta.clock.now;
  const f = meta.holders.find((h) => h.id === "f-vainganga");
  const d = dayStart(now);
  const ends = f.shiftEnds.map((m) => d + m * 60000).filter((t) => t > now);
  const deadlineAt = ends[0] ?? d + 86400000 + f.shiftEnds[0] * 60000;
  const v = await json("/api/requests", { factoryId: f.id, partText: "6205 2rs", partId: null, machineId: null, qty: 1, lineDownAt: d + (8 * 60 + 10) * 60000, costPerHour: 18000, deadlineAt });
  return v.request.id;
}

const id = opt("id", null) ?? (await demoRequest());

// a second request taken all the way to dispatch, for the track page
async function dispatchedRequest() {
  const rid = await demoRequest();
  const v = await json(`/api/requests/${rid}/outreach`, {});
  const p = v.request.outreach.pings[0];
  await json(`/api/pings/${p.id}/reply`, { answer: "yes", qty: 1, price: 180 });
  await json(`/api/requests/${rid}/pickup`, { mode: "runner" });
  return rid;
}
const trackId = opt("track", null) ?? (await dispatchedRequest());
const pages = [
  ["request", "/request"],
  ["search", `/request/${id}`],
  ["track", `/track/${trackId}`],
  ["holder", "/holder"],
  ["stock", "/stock"],
  ["network", "/network"],
  ["insights", "/insights"],
  ["grow", "/grow"],
  ["how", "/how-it-works"],
].filter(([n]) => !only || only.split(",").includes(n));

const browser = await launch();
let problems = 0;
for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    localStorage.setItem("partping-prefs", JSON.stringify({ state: { openingEnabled: false, role: "requester", holderId: "d-wanadongri", factoryId: "f-vainganga" }, version: 0 }));
    localStorage.setItem("partping-map", "3d"); // show the 3D map even on software WebGL
  });
  for (const [name, path] of pages) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (!["localhost", "127.0.0.1"].includes(u.hostname) && !u.protocol.startsWith("data") && !u.protocol.startsWith("blob")) errors.push(`outside request: ${r.url()}`);
    });
    await page.goto(base + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(name === "search" || name === "track" ? 2500 : 1200);
    const file = join(outDir, `${name}-${w}.png`);
    await page.screenshot({ path: file, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) errors.push(`horizontal overflow ${overflow}px`);
    console.log(`${errors.length ? "!!" : "ok"} ${file}${errors.length ? `\n   ${errors.join("\n   ")}` : ""}`);
    problems += errors.length;
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(problems ? `${problems} problems` : "no problems");
process.exit(problems ? 1 : 0);
