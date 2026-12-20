// Server-Sent Events fan-out plus "live holder" presence: a holder inbox open in a browser marks that
// holder as live, and the simulation never answers on a live holder's behalf.
import type { ServerEvent } from "@partping/shared";

export interface Client {
  id: number;
  holderId: string | null;
  send: (e: ServerEvent) => void;
}

export class Bus {
  private clients = new Map<number, Client>();
  private nextId = 1;
  private presence = new Map<string, number>();

  add(holderId: string | null, send: (e: ServerEvent) => void): () => void {
    const id = this.nextId++;
    this.clients.set(id, { id, holderId, send });
    if (holderId) this.presence.set(holderId, (this.presence.get(holderId) ?? 0) + 1);
    return () => {
      const c = this.clients.get(id);
      if (!c) return;
      this.clients.delete(id);
      if (c.holderId) {
        const n = (this.presence.get(c.holderId) ?? 1) - 1;
        if (n <= 0) this.presence.delete(c.holderId);
        else this.presence.set(c.holderId, n);
      }
    };
  }

  isLive(holderId: string): boolean {
    return (this.presence.get(holderId) ?? 0) > 0;
  }

  liveHolders(): string[] {
    return [...this.presence.keys()];
  }

  emit(e: ServerEvent) {
    for (const c of this.clients.values()) {
      try {
        c.send(e);
      } catch {
        /* a dead client is removed by its own abort handler */
      }
    }
  }

  get size() {
    return this.clients.size;
  }
}
