import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ServerEvent } from "@partping/shared";
import { ApiFailure } from "./api.ts";
import { onServerEvent } from "./events.ts";
import { simNow, useApp } from "./store.ts";

export interface Resource<T> {
  data: T | null;
  error: ApiFailure | null;
  loading: boolean;
  reload: () => void;
  setData: (d: T) => void;
}

/** Fetch data, refetch on deps change and on matching server events (debounced). */
export function useResource<T>(fetcher: () => Promise<T>, deps: unknown[], refetchOn?: (e: ServerEvent) => boolean): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const seq = useRef(0);
  const load = useCallback(() => {
    const n = ++seq.current;
    fetcherRef
      .current()
      .then((d) => {
        if (n !== seq.current) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => {
        if (n !== seq.current) return;
        setError(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
      })
      .finally(() => {
        if (n === seq.current) setLoading(false);
      });
  }, []);
  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const filterRef = useRef(refetchOn);
  filterRef.current = refetchOn;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = onServerEvent((e) => {
      if (filterRef.current?.(e)) {
        if (t) clearTimeout(t);
        t = setTimeout(load, 120);
      }
    });
    return () => {
      off();
      if (t) clearTimeout(t);
    };
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Re-render every `ms` with the interpolated simulation time. */
export function useSimNow(ms = 1000): number {
  const [, setTick] = useState(0);
  useApp((s) => s.clock);
  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return simNow();
}

/** Animation-frame driven sim time (for the meter). */
export function useSimNowRaf(active = true): number {
  const [t, setT] = useState(simNow());
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = 0;
    const loop = (ts: number) => {
      if (ts - last > 66) {
        setT(simNow());
        last = ts;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return active ? t : simNow();
}

function subscribeMedia(query: string) {
  return (cb: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  };
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(subscribeMedia(query), () => window.matchMedia(query).matches, () => false);
}

export function useReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}

let webglOk: boolean | null = null;
let softwareGl = false;
export function hasWebGL(): boolean {
  if (webglOk !== null) return webglOk;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    webglOk = Boolean(gl);
    if (gl) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      softwareGl = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    webglOk = false;
  }
  return webglOk;
}

/** WebGL that runs on the CPU (no GPU): works, but too slow to be the default for the 3D views. */
export function isSoftwareGL(): boolean {
  hasWebGL();
  return softwareGl;
}

const MAP_PREF = "partping-map";
/** The user's 3D/2D choice, if they made one. */
export function mapPreference(): "3d" | "2d" | null {
  try {
    const v = localStorage.getItem(MAP_PREF);
    return v === "3d" || v === "2d" ? v : null;
  } catch {
    return null;
  }
}
export function setMapPreference(v: "3d" | "2d") {
  try {
    localStorage.setItem(MAP_PREF, v);
  } catch {
    /* private mode */
  }
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · PartPing` : "PartPing";
  }, [title]);
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
