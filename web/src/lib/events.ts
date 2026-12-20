// One EventSource for the whole app. Holders connect with ?holder=<id> so the server treats them as live
// (the simulation then never answers on their behalf).
import type { ServerEvent } from "@partping/shared";
import { useApp } from "./store.ts";
import { API_BASE } from "./api.ts";

type Listener = (e: ServerEvent) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;
let currentKey = "";
let retry: ReturnType<typeof setTimeout> | null = null;

export function onServerEvent(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function connectEvents(holderId: string | null) {
  const key = holderId ?? "";
  if (source && key === currentKey) return;
  source?.close();
  if (retry) clearTimeout(retry);
  currentKey = key;
  const url = holderId ? `/api/events?holder=${encodeURIComponent(holderId)}` : "/api/events";
  const es = new EventSource(API_BASE + url);
  source = es;
  es.onopen = () => useApp.getState().setConnected(true);
  es.onmessage = (msg) => {
    let e: ServerEvent;
    try {
      e = JSON.parse(msg.data) as ServerEvent;
    } catch {
      return;
    }
    if (e.type === "clock" || e.type === "hello") useApp.getState().setClock(e.clock);
    for (const l of listeners) l(e);
  };
  es.onerror = () => {
    useApp.getState().setConnected(false);
    if (es.readyState === EventSource.CLOSED) {
      source = null;
      retry = setTimeout(() => connectEvents(holderId), 2000);
    }
  };
}
