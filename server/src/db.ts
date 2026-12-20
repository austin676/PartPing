// SQLite persistence (node:sqlite). Documents are stored as JSON with a few indexed columns.
// The store keeps holders, stock and requests in memory for fast ranking and writes through to disk.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildSeed, type ClockState, type Holder, type Outcome, type PartRequest, type StockLine } from "@partping/shared";

export class Store {
  db: DatabaseSync;
  holders = new Map<string, Holder>();
  stock = new Map<string, StockLine>();
  requests = new Map<string, PartRequest>();
  outcomes: Outcome[] = [];
  clock: ClockState = { now: 0, playing: false, speed: 10 };
  seedDay = 0;
  private stockByPart = new Map<string, Set<string>>();

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS holders (id TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stock (id TEXT PRIMARY KEY, holder_id TEXT NOT NULL, part_id TEXT, json TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS stock_part ON stock(part_id);
      CREATE INDEX IF NOT EXISTS stock_holder ON stock(holder_id);
      CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, status TEXT NOT NULL, factory_id TEXT NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS outcomes (request_id TEXT PRIMARY KEY, requested_at INTEGER NOT NULL, json TEXT NOT NULL);
    `);
  }

  isSeeded(): boolean {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = 'seedDay'").get() as { value: string } | undefined;
    return Boolean(row);
  }

  /** Seed on first start; deterministic for the given date. */
  seed(seedMs: number) {
    const data = buildSeed(seedMs);
    this.db.exec("BEGIN");
    try {
      this.db.exec("DELETE FROM kv; DELETE FROM holders; DELETE FROM stock; DELETE FROM requests; DELETE FROM outcomes;");
      const ih = this.db.prepare("INSERT INTO holders (id, json) VALUES (?, ?)");
      for (const h of data.holders) ih.run(h.id, JSON.stringify(h));
      const is = this.db.prepare("INSERT INTO stock (id, holder_id, part_id, json) VALUES (?, ?, ?, ?)");
      for (const l of data.stock) is.run(l.id, l.holderId, l.partId, JSON.stringify(l));
      const io = this.db.prepare("INSERT INTO outcomes (request_id, requested_at, json) VALUES (?, ?, ?)");
      for (const o of data.outcomes) io.run(o.requestId, o.requestedAt, JSON.stringify(o));
      const kv = this.db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)");
      kv.run("seedDay", String(seedMs));
      kv.run("clock", JSON.stringify(data.clock));
      kv.run("counter", "0");
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  load() {
    this.holders.clear();
    this.stock.clear();
    this.requests.clear();
    this.stockByPart.clear();
    for (const r of this.db.prepare("SELECT json FROM holders").all() as { json: string }[]) {
      const h = JSON.parse(r.json) as Holder;
      this.holders.set(h.id, h);
    }
    for (const r of this.db.prepare("SELECT json FROM stock").all() as { json: string }[]) {
      const l = JSON.parse(r.json) as StockLine;
      this.stock.set(l.id, l);
      this.indexLine(l);
    }
    for (const r of this.db.prepare("SELECT json FROM requests ORDER BY created_at").all() as { json: string }[]) {
      const q = JSON.parse(r.json) as PartRequest;
      this.requests.set(q.id, q);
    }
    this.outcomes = (this.db.prepare("SELECT json FROM outcomes ORDER BY requested_at").all() as { json: string }[]).map((r) => JSON.parse(r.json) as Outcome);
    const kv = (k: string) => (this.db.prepare("SELECT value FROM kv WHERE key = ?").get(k) as { value: string } | undefined)?.value;
    this.clock = JSON.parse(kv("clock") ?? '{"now":0,"playing":false,"speed":10}');
    this.seedDay = Number(kv("seedDay") ?? 0);
  }

  private indexLine(l: StockLine) {
    if (!l.partId) return;
    let s = this.stockByPart.get(l.partId);
    if (!s) this.stockByPart.set(l.partId, (s = new Set()));
    s.add(l.id);
  }

  linesForParts(partIds: string[]): StockLine[] {
    const out: StockLine[] = [];
    for (const p of partIds) for (const id of this.stockByPart.get(p) ?? []) {
      const l = this.stock.get(id);
      if (l && l.partId === p) out.push(l);
    }
    return out;
  }

  linesForHolder(holderId: string): StockLine[] {
    return [...this.stock.values()].filter((l) => l.holderId === holderId);
  }

  saveHolder(h: Holder) {
    this.holders.set(h.id, h);
    this.db.prepare("INSERT OR REPLACE INTO holders (id, json) VALUES (?, ?)").run(h.id, JSON.stringify(h));
  }

  saveLine(l: StockLine) {
    const prev = this.stock.get(l.id);
    if (prev?.partId && prev.partId !== l.partId) this.stockByPart.get(prev.partId)?.delete(l.id);
    this.stock.set(l.id, l);
    this.indexLine(l);
    this.db.prepare("INSERT OR REPLACE INTO stock (id, holder_id, part_id, json) VALUES (?, ?, ?, ?)").run(l.id, l.holderId, l.partId, JSON.stringify(l));
  }

  saveLines(lines: StockLine[]) {
    this.db.exec("BEGIN");
    try {
      for (const l of lines) this.saveLine(l);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  saveRequest(r: PartRequest) {
    this.requests.set(r.id, r);
    this.db
      .prepare("INSERT OR REPLACE INTO requests (id, created_at, status, factory_id, json) VALUES (?, ?, ?, ?, ?)")
      .run(r.id, r.createdAt, r.status, r.factoryId, JSON.stringify(r));
  }

  saveOutcome(o: Outcome) {
    this.outcomes = this.outcomes.filter((x) => x.requestId !== o.requestId);
    this.outcomes.push(o);
    this.db.prepare("INSERT OR REPLACE INTO outcomes (request_id, requested_at, json) VALUES (?, ?, ?)").run(o.requestId, o.requestedAt, JSON.stringify(o));
  }

  saveClock(c: ClockState) {
    this.clock = c;
    this.db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('clock', ?)").run(JSON.stringify(c));
  }

  nextCounter(): number {
    const cur = Number((this.db.prepare("SELECT value FROM kv WHERE key = 'counter'").get() as { value: string } | undefined)?.value ?? 0) + 1;
    this.db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('counter', ?)").run(String(cur));
    return cur;
  }

  close() {
    this.db.close();
  }
}
