// HTTP API (Hono). Every body is validated with the zod schemas in @partping/shared; errors come back as
// { error, fields[] } so the web app can show them inline next to the right field.
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { cors } from "hono/cors";
import type { z } from "zod";
import {
  ClockBodySchema,
  GateBodySchema,
  ImportCommitBodySchema,
  ImportPreviewBodySchema,
  LedgerBodySchema,
  LinePatchBodySchema,
  PickupBodySchema,
  RankBodySchema,
  RecountBodySchema,
  ReplyBodySchema,
  RequestInputSchema,
  TextReplyBodySchema,
  identify,
  parseReply,
  FAMILIES,
  type Family,
  type ServerEvent,
} from "@partping/shared";
import { HttpError, type Service } from "./service.ts";
import type { Sim } from "./sim.ts";

async function body<T extends z.ZodTypeAny>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? "body"), code: i.code, message: i.message }));
    throw new HttpError(422, "Please fix the highlighted fields", fields);
  }
  return parsed.data;
}

export function createApp(service: Service, sim: Sim | null) {
  const app = new Hono();

  // Only when the web app is hosted on another origin (for example Vercel): CORS_ORIGIN=https://partping.vercel.app
  const origins = (process.env["CORS_ORIGIN"] ?? "").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);
  if (origins.length) app.use("/api/*", cors({ origin: origins, allowMethods: ["GET", "POST", "PATCH", "OPTIONS"], allowHeaders: ["content-type"] }));

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message, fields: err.fields }, err.status as 400);
    console.error(err);
    return c.json({ error: "Something went wrong on the server" }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true, now: service.now(), holders: service.store.holders.size, stock: service.store.stock.size, requests: service.store.requests.size, clients: service.bus.size }));

  app.get("/api/meta", (c) => c.json(service.meta()));
  app.get("/api/catalogue", (c) => c.json(service.catalogue()));
  app.get("/api/identify", (c) => c.json(identify(c.req.query("q") ?? "")));
  app.post("/api/parse-reply", async (c) => c.json(parseReply((await body(c, TextReplyBodySchema)).text)));

  // ---- clock
  app.get("/api/clock", (c) => c.json(service.store.clock));
  app.post("/api/clock", async (c) => {
    const b = await body(c, ClockBodySchema);
    if (!sim) throw new HttpError(503, "Clock not running");
    return c.json(sim.update(b));
  });

  // ---- requests
  app.get("/api/requests", (c) => c.json(service.listRequests()));
  app.post("/api/requests", async (c) => c.json(service.createRequest(await body(c, RequestInputSchema)), 201));
  app.get("/api/requests/:id", (c) => c.json(service.view(c.req.param("id"))));
  app.post("/api/requests/:id/rank", async (c) => c.json(service.setRankMode(c.req.param("id"), (await body(c, RankBodySchema)).mode)));
  app.post("/api/requests/:id/outreach", (c) => c.json(service.startOutreach(c.req.param("id"))));
  app.post("/api/requests/:id/pickup", async (c) => c.json(service.choosePickup(c.req.param("id"), (await body(c, PickupBodySchema)).mode)));
  app.post("/api/requests/:id/gate", async (c) => c.json(service.verifyGate(c.req.param("id"), (await body(c, GateBodySchema)).code)));
  app.post("/api/requests/:id/restart", (c) => c.json(service.restart(c.req.param("id"))));
  app.get("/api/requests/:id/pulse", (c) => c.json(service.pulse(c.req.param("id"))));

  // ---- pings (holder side)
  app.post("/api/pings/:id/seen", (c) => {
    service.seen(c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/api/pings/:id/reply", async (c) => c.json(service.reply(c.req.param("id"), await body(c, ReplyBodySchema))));
  app.post("/api/pings/:id/text", async (c) => c.json(service.textReply(c.req.param("id"), (await body(c, TextReplyBodySchema)).text)));

  // ---- holders and stock
  app.get("/api/holders/:id/inbox", (c) => c.json(service.inbox(c.req.param("id"))));
  app.get("/api/holders/:id/stock", (c) => c.json(service.holderStock(c.req.param("id"))));
  app.post("/api/stock/recount", async (c) => {
    const b = await body(c, RecountBodySchema);
    return c.json(service.recount(b.holderId, b.lineIds));
  });
  app.patch("/api/stock/lines/:id", async (c) => c.json(service.patchLine(c.req.param("id"), await body(c, LinePatchBodySchema))));
  app.post("/api/stock/import/preview", async (c) => {
    const b = await body(c, ImportPreviewBodySchema);
    return c.json(service.importPreview(b.holderId, b.text, b.mapping as never, b.hasHeader));
  });
  app.post("/api/stock/import/commit", async (c) => {
    const b = await body(c, ImportCommitBodySchema);
    return c.json(service.importCommit(b.holderId, b.rows));
  });
  app.post("/api/stock/ledger", async (c) => {
    const b = await body(c, LedgerBodySchema);
    return c.json(service.ledger(b.holderId, b.part, b.qty, b.shelf));
  });

  // ---- network, insights, growth
  app.get("/api/network", (c) => c.json(service.network()));
  app.get("/api/insights", (c) => {
    const q = c.req.query();
    const family = q["family"] && (FAMILIES as string[]).includes(q["family"]) ? (q["family"] as Family) : null;
    return c.json(service.insights({ from: q["from"] ? Number(q["from"]) : undefined, to: q["to"] ? Number(q["to"]) : undefined, areaId: q["area"] || null, family }));
  });
  app.get("/api/growth", (c) => c.json(service.growth()));

  // ---- live updates
  app.get("/api/events", (c) => {
    const holderId = c.req.query("holder") || null;
    return streamSSE(c, async (stream) => {
      let closed = false;
      const queue: ServerEvent[] = [];
      let wake: (() => void) | null = null;
      const remove = service.bus.add(holderId, (e) => {
        queue.push(e);
        wake?.();
      });
      stream.onAbort(() => {
        closed = true;
        remove();
        wake?.();
      });
      await stream.writeSSE({ event: "message", data: JSON.stringify({ type: "hello", clock: service.store.clock } satisfies ServerEvent) });
      let lastBeat = Date.now();
      while (!closed) {
        while (queue.length && !closed) {
          const e = queue.shift()!;
          await stream.writeSSE({ event: "message", data: JSON.stringify(e) });
        }
        if (Date.now() - lastBeat > 15000) {
          await stream.writeSSE({ event: "ping", data: "{}" });
          lastBeat = Date.now();
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
          setTimeout(resolve, 5000);
        });
        wake = null;
      }
    });
  });

  app.all("/api/*", (c) => c.json({ error: `No API route ${c.req.method} ${c.req.path}` }, 404));
  return app;
}
