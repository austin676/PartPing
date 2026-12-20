// Chooses the 3D map (lazy) on wide screens with WebGL, the 2D SVG map otherwise. A failing WebGL context
// falls back to 2D through an error boundary. The user can switch.
import { Component, Suspense, lazy, useState, type ReactNode } from "react";
import { hasWebGL, isSoftwareGL, mapPreference, setMapPreference, useMediaQuery } from "../../lib/hooks.ts";
import { Map2D } from "./Map2D.tsx";
import type { MapProps } from "./types.ts";

const Map3D = lazy(() => import("./Map3D.tsx"));

class GLBoundary extends Component<{ fallback: ReactNode; children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function MapView(props: MapProps & { prefer?: "auto" | "2d" }) {
  const wide = useMediaQuery("(min-width: 900px)");
  const [mode, setMode] = useState<"3d" | "2d" | null>(() => mapPreference() ?? (isSoftwareGL() ? "2d" : null));
  const [glFailed, setGlFailed] = useState(false);
  const can3d = wide && !glFailed && hasWebGL();
  const effective = !can3d ? "2d" : mode ?? (props.prefer === "2d" ? "2d" : "3d");
  const flat = <Map2D {...props} />;
  return (
    <div className="relative border border-ink overflow-hidden">
      {effective === "3d" ? (
        <GLBoundary fallback={flat} onFail={() => setGlFailed(true)}>
          <Suspense fallback={flat}>
            <Map3D {...props} />
          </Suspense>
        </GLBoundary>
      ) : (
        flat
      )}
      <div className="absolute right-2 top-2 flex gap-1">
        {can3d ? (
          <button className="btn btn-sm bg-paper" onClick={() => {
              const next = effective === "3d" ? "2d" : "3d";
              setMapPreference(next);
              setMode(next);
            }} aria-label={`Switch to ${effective === "3d" ? "2D" : "3D"} map`}>
            {effective === "3d" ? "2D" : "3D"}
          </button>
        ) : null}
      </div>
      <MapLegend />
    </div>
  );
}

export function MapLegend() {
  return (
    <div className="absolute left-2 top-2 bg-paper/95 border border-ink px-2 py-1 text-[11px] flex flex-wrap gap-x-3 gap-y-0.5 max-w-[calc(100%-80px)] pointer-events-none">
      <span className="inline-flex items-center gap-1">
        <svg width="10" height="10" aria-hidden="true">
          <rect x="1" y="1" width="8" height="8" fill="#111418" />
        </svg>
        Factory stores
      </span>
      <span className="inline-flex items-center gap-1">
        <svg width="10" height="10" aria-hidden="true">
          <circle cx="5" cy="5" r="4" fill="#111418" />
        </svg>
        Dealer
      </span>
      <span className="inline-flex items-center gap-1">
        <svg width="10" height="10" aria-hidden="true">
          <path d="M5 1L9 9H1Z" fill="#111418" />
        </svg>
        Repair shop
      </span>
      <span className="inline-flex items-center gap-1">
        <svg width="14" height="10" aria-hidden="true">
          <rect x="1" y="1" width="12" height="8" fill="#F2C200" fillOpacity="0.6" stroke="#111418" />
        </svg>
        Travel-time ring
      </span>
    </div>
  );
}
