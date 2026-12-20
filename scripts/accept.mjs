// Acceptance checklist (spec section 10) in real browsers. Needs `npm run build` first.
// Starts its own server on port 8799 with a temporary database, walks every check with two browser
// contexts (requester and holder), restarts the server once, and exits non-zero on any failure.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), "partping-accept-"));
const DB = join(tmp, "accept.db");
const IST = 5.5 * 3600000;
const dayStart = (t) => Math.floor((t + IST) / 86400000) * 86400000 - IST;

if (!existsSync(join(root, "web", "dist", "index.html"))) {
  console.error("web/dist is missing: run `npm run build` first.");
  process.exit(2);
}

// ------------------------------------------------------------------ helpers
const results = [];
let failed = 0;
async function check(name, fn) {
  const t = Date.now();
  try {
    const note = await fn();
    results.push({ ok: true, name, note });
    console.log(`  ok    ${name}${note ? `  (${note})` : ""}  [${Date.now() - t} ms]`);
  } catch (e) {
    failed++;
    results.push({ ok: false, name, note: String(e?.message ?? e) });
    console.log(`  FAIL  ${name}\n        ${String(e?.message ?? e).split("\n").slice(0, 6).join("\n        ")}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function api(path, body, method) {
  const res = await fetch(BASE + path, body !== undefined ? { method: method ?? "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${text.slice(0, 200)}`);
  return json;
}

let server = null;
async function startServer() {
  server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", join(root, "server", "src", "index.ts")], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), PARTPING_DB: DB },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`server did not start:\n${log}`);
}
async function stopServer() {
  if (!server) return;
  const s = server;
  server = null;
  await new Promise((resolve) => {
    s.once("exit", resolve);
    s.kill();
    setTimeout(resolve, 3000);
  });
}

const PREFS = (state) => JSON.stringify({ state: { openingEnabled: false, factoryId: "f-vainganga", ...state }, version: 0 });
const consoleErrors = [];
/** Write prefs into the page's own storage (the page must be on the app origin). */
async function setPrefs(page, prefs) {
  // switch holder the way a user does: the picker on the inbox page
  await page.goto(BASE + "/holder", { waitUntil: "networkidle" });
  await page.getByLabel("You are answering as").selectOption(prefs.holderId);
  await page.waitForTimeout(300);
}
const outside = [];
async function newPage(browser, prefs, label) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript((p) => {
    if (!localStorage.getItem("partping-prefs")) localStorage.setItem("partping-prefs", p);
  }, PREFS(prefs));
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(`[${label}] ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`[${label}] ${String(e)}`));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!["127.0.0.1", "localhost"].includes(u.hostname) && !["data:", "blob:"].includes(u.protocol)) outside.push(r.url());
  });
  return { ctx, page };
}

// ------------------------------------------------------------------ run
console.log(`PartPing acceptance: server ${BASE}, db ${DB}`);
await startServer();
const browser = await launch();
const { page: req } = await newPage(browser, { role: "requester", holderId: "d-wanadongri" }, "requester");

let requestId = null;
let topHolder = null;

await check("Hingna line down at Rs 18,000/h, '6205 2rs' gives 3+ options incl. an equivalent brand, plus filtered-out reasons", async () => {
  await req.goto(`${BASE}/request`, { waitUntil: "networkidle" });
  await req.locator("#factory").selectOption("f-vainganga");
  await req.locator("#cost").fill("18000");
  await req.locator("#part").fill("6205 2rs");
  await req.keyboard.press("Escape");
  await req.locator("#linedown").fill("08:10");
  await req.locator("#deadline").selectOption("shift");
  await req.getByRole("button", { name: "Find the part" }).click();
  await req.waitForURL(/\/request\/r-/);
  requestId = req.url().split("/request/")[1];
  await req.locator("[data-option]").first().waitFor();
  const v = await api(`/api/requests/${requestId}`);
  assert(v.factory.areaId === "hingna", "factory is not in Hingna");
  assert(v.request.costPerHour === 18000, "cost per hour is not 18,000");
  assert(v.options.length >= 3, `only ${v.options.length} options`);
  const brands = new Set(v.options.map((o) => o.brand).filter(Boolean));
  assert(v.options.some((o) => o.partId !== v.part.id), "no equivalent part among the options");
  assert(brands.size >= 1, "no branded equivalent among the options");
  assert(v.filtered.length > 0 && v.filtered.every((f) => f.reason.length > 5), "no filtered-out options with reasons");
  await req.getByRole("button", { name: /Filtered out/ }).click();
  await req.getByText(v.filtered[0].reason).first().waitFor();
  const shown = await req.locator("[data-option]").count();
  topHolder = v.options[0].holderId;
  return `${v.options.length} options (${shown} shown), brands ${[...brands].join("/")}, ${v.filtered.length} filtered`;
});

await check("Changing the ranking preference reorders the options", async () => {
  const order = async () => (await req.locator("[data-option]").evaluateAll((els) => els.slice(0, 6).map((e) => e.getAttribute("data-option")))).join(",");
  const before = await order();
  for (const name of ["Most certain", "Lowest total cost", "Exact part only"]) {
    await req.getByRole("radio", { name }).click();
    await req.waitForFunction((b) => [...document.querySelectorAll("[data-option]")].slice(0, 6).map((e) => e.getAttribute("data-option")).join(",") !== b, before, { timeout: 4000 }).catch(() => {});
    const after = await order();
    if (after !== before) {
      await req.getByRole("radio", { name: "Fastest restart" }).click();
      await req.waitForTimeout(400);
      const v = await api(`/api/requests/${requestId}`);
      topHolder = v.options[0].holderId;
      return `"${name}" changed the top 6`;
    }
  }
  throw new Error("no ranking mode changed the order");
});

const { page: hold } = await newPage(browser, { role: "holder", holderId: "d-wanadongri" }, "holder");
await check("Two contexts: holder sees the ping within 2 s, taps Have it, requester sees the confirmation within 2 s", async () => {
  await setPrefs(hold, { role: "holder", holderId: topHolder });
  await hold.waitForTimeout(600); // SSE presence registered
  const health = await api("/api/network");
  assert(health.live.includes(topHolder), `holder ${topHolder} not live (live: ${health.live.join(",")})`);
  await req.getByRole("button", { name: /Ping best/ }).click();
  let t = Date.now();
  await hold.locator("[data-ping]").first().waitFor({ timeout: 2000 });
  const seen = Date.now() - t;
  await hold.getByRole("button", { name: /^Have it/ }).first().click();
  t = Date.now();
  await req.getByText("CONFIRMED", { exact: true }).waitFor({ timeout: 2000 });
  const conf = Date.now() - t;
  const v = await api(`/api/requests/${requestId}`);
  assert(v.request.confirmed?.holderId === topHolder, "confirmed holder is not the live holder");
  assert(v.request.outreach.pings.find((p) => p.holderId === topHolder).reply.by === "holder", "reply was not from the live holder");
  return `ping in ${seen} ms, confirmation in ${conf} ms`;
});

await check('A declined wave pings the next wave; "YES 2 450" parses to qty 2 at Rs 450', async () => {
  const meta = await api("/api/meta");
  const d = dayStart(meta.clock.now);
  const v = await api("/api/requests", { factoryId: "f-tarang", partText: "B52", qty: 1, lineDownAt: meta.clock.now - 20 * 60000, costPerHour: 9000, deadlineAt: d + 22 * 3600000 });
  const id = v.request.id;
  await api(`/api/requests/${id}/outreach`, {});
  let r = await api(`/api/requests/${id}`);
  const wave1 = r.request.outreach.pings.filter((p) => p.wave === 1 && ["sent", "seen"].includes(p.status));
  for (const p of wave1) await api(`/api/pings/${p.id}/reply`, { answer: "no" }).catch(() => {});
  r = await api(`/api/requests/${id}`);
  const waves = r.request.outreach.waves.length;
  assert(waves >= 2 || r.request.status === "confirmed", `still ${waves} wave(s) after every wave-1 holder said no`);
  const parsed = await api("/api/parse-reply", { text: "YES 2 450" });
  assert(parsed.answer === "yes" && parsed.qty === 2 && parsed.price === 450, `parsed ${JSON.stringify(parsed)}`);
  // and the holder inbox preview reads it the same way
  const r2 = await api(`/api/requests/${id}`);
  const open = r2.request.outreach.pings.find((p) => ["sent", "seen"].includes(p.status));
  if (open) {
    await setPrefs(hold, { role: "holder", holderId: open.holderId });
    await hold.locator(`[data-ping="${open.id}"]`).waitFor();
    const box = hold.locator(`[data-ping="${open.id}"] input.field.mono`).first();
    await box.fill("YES 2 450");
    await hold.locator(`[data-ping="${open.id}"]`).getByText("Rs 450").waitFor({ timeout: 2000 });
  }
  return `${wave1.length} said no, wave ${waves} went out; inbox preview reads qty 2 at Rs 450`;
});

let importedHolder = "d-wadi-tools";
await check("Importing fixtures/messy-stock.csv gives all four outcomes, and an imported part is findable straight away", async () => {
  const { page: st } = await newPage(browser, { role: "holder", holderId: importedHolder }, "stock");
  await st.goto(`${BASE}/stock`, { waitUntil: "networkidle" });
  await st.getByRole("button", { name: /Load the sample messy list/ }).click();
  await st.getByText("3. Cleaning report").waitFor();
  const counts = (await st.locator("button[aria-pressed] .mono").allInnerTexts()).map(Number);
  assert(counts.length === 4 && counts.every((n) => n > 0), `outcome counts ${counts.join("/")}`);
  const rows = counts.reduce((a, b) => a + b, 0);
  assert(rows >= 38 && rows <= 42, `${rows} rows read`);
  await st.getByRole("button", { name: /^Import \d+ rows/ }).click();
  await st.getByText(/They are searchable now/).waitFor();
  const meta = await api("/api/meta");
  const d = dayStart(meta.clock.now);
  const v = await api("/api/requests", { factoryId: "f-nilgiri", partText: "E3Z-T81 2M", qty: 1, lineDownAt: meta.clock.now - 10 * 60000, costPerHour: 12000, deadlineAt: d + 22 * 3600000 });
  const all = [...v.options.map((o) => o.holderId), ...v.filtered.map((f) => f.holderId)];
  assert(all.includes(importedHolder), `imported holder not found for E3Z-T81 (options ${v.options.length})`);
  await st.context().close();
  return `clean/fixed/needs/rejected = ${counts.join("/")}; E3Z-T81 at ${importedHolder} is ${v.options.some((o) => o.holderId === importedHolder) ? "an option" : "listed (filtered)"}`;
});

let before = null;
await check("Finishing the delivery stops the meter, records savings, updates Insights, holder reliability and a later freshness score", async () => {
  const ins0 = await api("/api/insights");
  const meta0 = await api("/api/meta");
  const h0 = meta0.holders.find((h) => h.id === topHolder);
  before = { requests: ins0.totals.requests, h0 };
  await req.goto(`${BASE}/request/${requestId}`, { waitUntil: "networkidle" });
  await req.locator('button:has-text("Own runner (bike)")').click();
  await req.waitForURL(/\/track\//);
  await req.getByRole("button", { name: /Fast-forward to arrival/ }).click();
  await req.waitForFunction(() => !document.body.innerText.includes("Fast-forwarding"), null, { timeout: 15000 });
  const code = (await api(`/api/requests/${requestId}`)).request.pickup.handoverCode;
  await req.waitForFunction(async () => true);
  for (let i = 0; i < 40; i++) {
    const s = (await api(`/api/requests/${requestId}`)).request.status;
    if (s === "at-gate") break;
    await req.waitForTimeout(250);
  }
  await req.getByLabel(/Gate check/).fill("0000" === code ? "1111" : "0000");
  await req.getByRole("button", { name: "Check code" }).click();
  await req.getByText(/Code does not match/).waitFor({ timeout: 3000 });
  await req.getByLabel(/Gate check/).fill(code);
  await req.getByRole("button", { name: "Check code" }).click();
  await req.getByRole("button", { name: /Line is running again/ }).click();
  await req.getByText(/Meter stopped at/).waitFor({ timeout: 4000 });
  const v = await api(`/api/requests/${requestId}`);
  assert(v.request.status === "running" && v.request.restartedAt, "line not running");
  const m1 = await req.locator('[aria-label="Downtime meter"] .mono').first().innerText();
  await req.waitForTimeout(1500);
  const m2 = await req.locator('[aria-label="Downtime meter"] .mono').first().innerText();
  assert(m1 === m2, `meter still moving (${m1} -> ${m2})`);
  const s = v.request.summary;
  assert(typeof s.savedRs === "number" && s.downtimeMinutes > 0, "no savings recorded");
  const ins1 = await api("/api/insights");
  assert(ins1.totals.requests === ins0.totals.requests + 1, `insights requests ${ins0.totals.requests} -> ${ins1.totals.requests}`);
  const h1 = (await api("/api/meta")).holders.find((h) => h.id === topHolder);
  assert(h1.reliability !== h0.reliability || h1.replyMin !== h0.replyMin || h1.accuracy !== h0.accuracy, "holder scores unchanged");
  assert(s.learning.some((l) => /freshness/i.test(l.text) && l.after !== l.before), "no later freshness change in the summary");
  return `downtime ${Math.round(s.downtimeMinutes)} min, saved Rs ${Math.round(s.savedRs)}, reliability ${h0.reliability.toFixed(3)} -> ${h1.reliability.toFixed(3)}`;
});

await check("A server restart keeps the data", async () => {
  const n0 = (await api("/api/requests")).length;
  await stopServer();
  await startServer();
  const list = await api("/api/requests");
  const v = await api(`/api/requests/${requestId}`);
  assert(list.length === n0, `requests ${n0} -> ${list.length}`);
  assert(v.request.status === "running", `status after restart ${v.request.status}`);
  const st = await api(`/api/holders/${importedHolder}/stock`);
  assert(st.lines.some((l) => l.source === "csv"), "imported stock lost");
  return `${list.length} requests and the imported stock survived`;
});

await check("The Grow curve comes from the simulation and rises", async () => {
  const g = await api("/api/growth");
  const ps = g.points.map((p) => p.pFilled4h);
  assert(ps.length >= 60, `${ps.length} points`);
  for (let i = 1; i < ps.length; i++) assert(ps[i] >= ps[i - 1] - 1e-9, `curve falls at ${i}`);
  assert(ps[ps.length - 1] > ps[0] + 0.3, "curve barely rises");
  assert(g.samples > 0 && /request/i.test(g.method), "no simulation method");
  await req.goto(`${BASE}/grow`, { waitUntil: "networkidle" });
  await req.getByText(/Five stages/).waitFor();
  return `${(ps[0] * 100).toFixed(0)}% -> ${(ps[ps.length - 1] * 100).toFixed(0)}% over ${ps.length} holders, ${g.samples} simulated requests`;
});

await check("The How it works pulse shows real outputs", async () => {
  await req.goto(`${BASE}/how-it-works`, { waitUntil: "networkidle" });
  await req.getByRole("button", { name: /Run with my last request/ }).click();
  await req.getByText(/Pulse for request/).waitFor();
  const p = await api(`/api/requests/${requestId}/pulse`);
  await req.getByText(p.modules.identify.label, { exact: true }).first().waitFor();
  await req.getByText(p.modules.intake.factory, { exact: true }).first().waitFor();
  assert(p.modules.learning && p.modules.tracking, "pulse lacks tracking or learning");
  return `identify ${p.modules.identify.label}, rank ${p.modules.rank.options} options`;
});

await check("Every page renders without console errors or outside requests", async () => {
  // earlier checks cause expected failures (a deliberate wrong gate code, the server restart): start clean
  consoleErrors.length = 0;
  // sweep with the 3D map forced on, so both map renderers are exercised (default here is 2D: software WebGL)
  await req.evaluate(() => localStorage.setItem("partping-map", "3d"));
  for (const path of ["/request", `/request/${requestId}`, `/track/${requestId}`, "/holder", "/stock", "/network", "/insights", "/grow", "/how-it-works", "/nope"]) {
    await req.goto(BASE + path, { waitUntil: "networkidle" });
    await req.waitForTimeout(700);
    const text = await req.locator("body").innerText();
    assert(text.includes("Pilot network: businesses and stock are illustrative"), `${path}: footer missing`);
  }
  assert(!outside.length, `outside requests: ${outside.slice(0, 3).join(", ")}`);
  assert(!consoleErrors.length, `console errors:\n${consoleErrors.slice(0, 5).join("\n")}`);
  return "10 routes";
});

await check("No real company names among holders; phone numbers are fictional +91 555", async () => {
  const meta = await api("/api/meta");
  const REAL = /\b(tata|mahindra|bajaj|reliance|larsen|l&t|godrej|kirloskar|bosch|siemens|ashok leyland|hindalco|jsw|essar|adani|maruti|hero|tvs|cummins|abb|honeywell|skf india|schaeffler|timken|crompton|havells|bhel|sail|ultratech|dalmia|vedanta)\b/i;
  const bad = meta.holders.filter((h) => REAL.test(h.name));
  assert(!bad.length, `real-looking names: ${bad.map((h) => h.name).join(", ")}`);
  const phones = meta.holders.map((h) => h.contact.phone);
  assert(phones.every((p) => /^\+91 555\d{2} \d{5}$/.test(p)), `non-fictional phone: ${phones.find((p) => !/^\+91 555\d{2} \d{5}$/.test(p))}`);
  const BRANDS = /\b(SKF|FAG|NSK|NTN|Gates|Fenni|Omron|Festo|Schneider)\b/;
  const brandHolders = meta.holders.filter((h) => BRANDS.test(h.name));
  assert(!brandHolders.length, `brand used as a stockist: ${brandHolders.map((h) => h.name).join(", ")}`);
  return `${meta.holders.length} holders checked`;
});

await browser.close();
await stopServer();
try {
  rmSync(tmp, { recursive: true, force: true });
} catch {
  /* Windows may hold the WAL file briefly */
}
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
