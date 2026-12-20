// Wire store, service, simulation and app together. Used by index.ts and the tests.
import { Store } from "./db.ts";
import { Bus } from "./bus.ts";
import { Service } from "./service.ts";
import { Sim } from "./sim.ts";
import { createApp } from "./app.ts";

export interface Booted {
  store: Store;
  service: Service;
  sim: Sim;
  app: ReturnType<typeof createApp>;
}

export function boot(dbPath: string, opts: { seedMs?: number; startClock?: boolean } = {}): Booted {
  const store = new Store(dbPath);
  if (!store.isSeeded()) {
    const t = performance.now();
    store.seed(opts.seedMs ?? Date.now());
    console.log(`[partping] seeded database in ${Math.round(performance.now() - t)} ms`);
  }
  store.load();
  const bus = new Bus();
  const service = new Service(store, bus);
  const sim = new Sim(service);
  if (opts.startClock !== false) sim.start();
  const app = createApp(service, sim);
  return { store, service, sim, app };
}
