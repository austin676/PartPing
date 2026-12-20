// Simulation clock driver: advances the shared clock by real elapsed time x speed and lets the service
// play simulated holder replies, wave timeouts and delivery movement. Pauses cleanly; persists the clock.
import { advanceClock, setClock, type ClockState } from "@partping/shared";
import type { Service } from "./service.ts";

export class Sim {
  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  private lastBroadcast = 0;
  private lastPersist = 0;
  service: Service;

  constructor(service: Service) {
    this.service = service;
  }

  start(intervalMs = 250) {
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  tick() {
    const t = performance.now();
    const dt = t - this.last;
    this.last = t;
    const store = this.service.store;
    const next = advanceClock(store.clock, dt);
    store.clock = next;
    this.service.advance(next.now);
    if (t - this.lastPersist > 2000) {
      store.saveClock(next);
      this.lastPersist = t;
    }
    if (t - this.lastBroadcast > 1000) {
      this.service.bus.emit({ type: "clock", clock: next });
      this.lastBroadcast = t;
    }
  }

  update(patch: { playing?: boolean; speed?: number; jumpMinutes?: number }): ClockState {
    const store = this.service.store;
    let c = setClock(store.clock, { playing: patch.playing, speed: patch.speed });
    if (patch.jumpMinutes) {
      // replay minute by minute so replies, timeouts and later waves happen in order
      const target = c.now + patch.jumpMinutes * 60_000;
      for (let t = c.now + 60_000; t < target; t += 60_000) {
        store.clock = { ...c, now: t };
        this.service.advance(t);
      }
      c = { ...c, now: target };
      store.clock = c;
      this.service.advance(target);
    }
    this.service.setClock(c);
    return c;
  }
}
