import { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import Lenis from "lenis";
import type { Meta } from "@partping/shared";
import { TopBar, Footer } from "./components/TopBar.tsx";
import { CommandPalette } from "./components/CommandPalette.tsx";
import { Loading } from "./components/ui.tsx";
import { api, ApiFailure } from "./lib/api.ts";
import { connectEvents, onServerEvent } from "./lib/events.ts";
import { useApp } from "./lib/store.ts";
import { useReducedMotion } from "./lib/hooks.ts";
import { Opening } from "./components/Opening.tsx";

const RequestPage = lazy(() => import("./pages/RequestPage.tsx"));
const SearchPage = lazy(() => import("./pages/SearchPage.tsx"));
const TrackPage = lazy(() => import("./pages/TrackPage.tsx"));
const HolderPage = lazy(() => import("./pages/HolderPage.tsx"));
const StockPage = lazy(() => import("./pages/StockPage.tsx"));
const NetworkPage = lazy(() => import("./pages/NetworkPage.tsx"));
const InsightsPage = lazy(() => import("./pages/InsightsPage.tsx"));
const GrowPage = lazy(() => import("./pages/GrowPage.tsx"));
const HowPage = lazy(() => import("./pages/HowPage.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

let lenisInstance: Lenis | null = null;
export function scrollToTop() {
  if (lenisInstance) lenisInstance.scrollTo(0, { immediate: true });
  else window.scrollTo(0, 0);
}

function Shell() {
  const role = useApp((s) => s.role);
  const holderId = useApp((s) => s.holderId);
  const metaError = useApp((s) => s.metaError);
  const meta = useApp((s) => s.meta);
  const reduced = useReducedMotion();
  const location = useLocation();
  const [retrying, setRetrying] = useState(0);

  // meta + live updates
  useEffect(() => {
    let alive = true;
    api
      .get<Meta>("/api/meta")
      .then((m) => alive && useApp.getState().setMeta(m))
      .catch((e: unknown) => alive && useApp.getState().setMeta(null, e instanceof ApiFailure ? e.message : "Server not reachable"));
    return () => {
      alive = false;
    };
  }, [retrying]);
  useEffect(() => {
    connectEvents(role === "holder" ? holderId : null);
  }, [role, holderId]);
  useEffect(
    () =>
      onServerEvent((e) => {
        if (e.type === "holders" || e.type === "stock") api.get<Meta>("/api/meta").then((m) => useApp.getState().setMeta(m)).catch(() => {});
      }),
    [],
  );
  useEffect(() => {
    if (!metaError) return;
    const t = setTimeout(() => setRetrying((n) => n + 1), 4000);
    return () => clearTimeout(t);
  }, [metaError, retrying]);

  // smooth scrolling (off for reduced motion)
  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({ duration: 1.05, easing: (t) => 1 - Math.pow(1 - t, 4), autoRaf: true });
    lenisInstance = lenis;
    return () => {
      lenis.destroy();
      lenisInstance = null;
    };
  }, [reduced]);
  useEffect(() => {
    scrollToTop();
    useApp.getState().setNavOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 btn btn-primary">
        Skip to content
      </a>
      <TopBar />
      {metaError && !meta ? (
        <div role="alert" className="bg-ink text-paper">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-2 text-[14px] flex flex-wrap gap-x-4">
            <strong>Server not reachable.</strong>
            <span>Start it with npm run dev. Retrying every few seconds.</span>
          </div>
        </div>
      ) : null}
      <main id="main" className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 sm:py-8">
        <Suspense fallback={<Loading label="Loading page" />}>
          <Routes>
            <Route path="/" element={<Navigate to="/request" replace />} />
            <Route path="/request" element={<RequestPage />} />
            <Route path="/request/:id" element={<SearchPage />} />
            <Route path="/track/:id" element={<TrackPage />} />
            <Route path="/holder" element={<HolderPage />} />
            <Route path="/stock" element={<StockPage />} />
            <Route path="/network" element={<NetworkPage />} />
            <Route path="/insights" element={<InsightsPage />} />
            <Route path="/grow" element={<GrowPage />} />
            <Route path="/how-it-works" element={<HowPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <CommandPalette />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
      <Opening />
    </BrowserRouter>
  );
}
