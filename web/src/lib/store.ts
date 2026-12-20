// App-wide state (zustand): role, which holder/factory the demo user is, clock, meta, preferences.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ClockState, Meta, Role } from "@partping/shared";

interface AppState {
  role: Role;
  holderId: string;
  factoryId: string;
  openingEnabled: boolean;
  lastRequestId: string | null;
  meta: Meta | null;
  metaError: string | null;
  clock: ClockState;
  clockReceivedAt: number;
  connected: boolean;
  paletteOpen: boolean;
  navOpen: boolean;
  setRole: (r: Role) => void;
  setHolderId: (id: string) => void;
  setFactoryId: (id: string) => void;
  setOpeningEnabled: (v: boolean) => void;
  setLastRequestId: (id: string) => void;
  setMeta: (m: Meta | null, err?: string | null) => void;
  setClock: (c: ClockState) => void;
  setConnected: (v: boolean) => void;
  setPaletteOpen: (v: boolean) => void;
  setNavOpen: (v: boolean) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      role: "requester",
      holderId: "d-wanadongri",
      factoryId: "f-vainganga",
      openingEnabled: true,
      lastRequestId: null,
      meta: null,
      metaError: null,
      clock: { now: 0, playing: false, speed: 10 },
      clockReceivedAt: 0,
      connected: false,
      paletteOpen: false,
      navOpen: false,
      setRole: (role) => set({ role }),
      setHolderId: (holderId) => set({ holderId }),
      setFactoryId: (factoryId) => set({ factoryId }),
      setOpeningEnabled: (openingEnabled) => set({ openingEnabled }),
      setLastRequestId: (lastRequestId) => set({ lastRequestId }),
      setMeta: (meta, err = null) => set(meta ? { meta, metaError: null, clock: meta.clock, clockReceivedAt: performance.now() } : { metaError: err }),
      setClock: (clock) => set({ clock, clockReceivedAt: performance.now() }),
      setConnected: (connected) => set({ connected }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setNavOpen: (navOpen) => set({ navOpen }),
    }),
    {
      name: "partping-prefs",
      partialize: (s) => ({ role: s.role, holderId: s.holderId, factoryId: s.factoryId, openingEnabled: s.openingEnabled, lastRequestId: s.lastRequestId }),
    },
  ),
);

/** Simulated "now", interpolated between server clock broadcasts. */
export function simNow(): number {
  const { clock, clockReceivedAt } = useApp.getState();
  if (!clock.playing || !clockReceivedAt) return clock.now;
  return clock.now + (performance.now() - clockReceivedAt) * clock.speed;
}

/** Stable empty list for selectors (a fresh [] each render would loop useSyncExternalStore). */
export const NO_HOLDERS: import("@partping/shared").HolderSummary[] = [];
