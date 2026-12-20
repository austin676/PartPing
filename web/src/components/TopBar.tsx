import { NavLink, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { fmtDayDate, fmtTimeSec, type Role } from "@partping/shared";
import { useApp } from "../lib/store.ts";
import { api } from "../lib/api.ts";
import { useSimNow } from "../lib/hooks.ts";
import { Segmented } from "./ui.tsx";
import { kindLabel } from "../lib/format.ts";

export const NAV = [
  { to: "/request", label: "Request" },
  { to: "/holder", label: "Holder inbox" },
  { to: "/stock", label: "Stock" },
  { to: "/network", label: "Network" },
  { to: "/insights", label: "Insights" },
  { to: "/grow", label: "Grow" },
  { to: "/how-it-works", label: "How it works" },
];

const ROLE_HOME: Record<Role, string> = { requester: "/request", holder: "/holder", desk: "/network" };

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-bold text-[18px] tracking-tight">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M9 3h14l6 6v20H3V9z" fill="#F2C200" stroke="#111418" strokeWidth="2" />
        <circle cx="16" cy="10" r="2.6" fill="#FAFAF7" stroke="#111418" strokeWidth="2" />
        <path d="M9 18h14M9 23h9" stroke="#111418" strokeWidth="2" />
      </svg>
      PartPing
    </span>
  );
}

function Clock() {
  const now = useSimNow(1000);
  const clock = useApp((s) => s.clock);
  const connected = useApp((s) => s.connected);
  const set = async (patch: { playing?: boolean; speed?: number }) => {
    try {
      const c = await api.post<typeof clock>("/api/clock", patch);
      useApp.getState().setClock(c);
    } catch {
      /* banner shows server state */
    }
  };
  if (!clock.now) return <span className="label">Nagpur clock</span>;
  return (
    <div className="flex items-center gap-2" aria-label="Simulation clock, Nagpur time">
      <span
        className={`inline-block w-2 h-2 ${connected ? "bg-ink" : "bg-alarm"}`}
        title={connected ? "Live updates connected" : "Live updates reconnecting"}
        aria-label={connected ? "Live" : "Reconnecting"}
      />
      <span className="mono text-[13px] leading-tight text-right">
        <span className="hidden xl:inline text-ink-2">{fmtDayDate(now)} · </span>
        <span className="font-semibold">{fmtTimeSec(now)}</span>
        <span className="text-ink-2"> IST</span>
      </span>
      <button className="btn btn-sm" onClick={() => set({ playing: !clock.playing })} aria-label={clock.playing ? "Pause simulation clock" : "Play simulation clock"}>
        {clock.playing ? "Pause" : "Play"}
      </button>
      <Segmented
        size="sm"
        label="Clock speed"
        value={String(clock.speed) as "1" | "10" | "60"}
        options={[
          { value: "1", label: "1x" },
          { value: "10", label: "10x" },
          { value: "60", label: "60x" },
        ]}
        onChange={(v) => set({ speed: Number(v) })}
      />
    </div>
  );
}

function HolderSelect() {
  const meta = useApp((s) => s.meta);
  const holderId = useApp((s) => s.holderId);
  const setHolderId = useApp((s) => s.setHolderId);
  if (!meta) return null;
  const groups = (["dealer", "factory", "repair"] as const).map((k) => ({ k, items: meta.holders.filter((h) => h.kind === k).sort((a, b) => a.name.localeCompare(b.name)) }));
  return (
    <label className="flex items-center gap-2 min-w-0">
      <span className="sr-only">Which holder are you</span>
      <select className="field !min-h-[32px] !py-1 !text-[13px] max-w-[220px]" value={holderId} onChange={(e) => setHolderId(e.target.value)} aria-label="Which holder are you">
        {groups.map((g) => (
          <optgroup key={g.k} label={kindLabel(g.k)}>
            {g.items.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function TopBar() {
  const role = useApp((s) => s.role);
  const setRole = useApp((s) => s.setRole);
  const navOpen = useApp((s) => s.navOpen);
  const setNavOpen = useApp((s) => s.setNavOpen);
  const setPaletteOpen = useApp((s) => s.setPaletteOpen);
  const navigate = useNavigate();
  const switchRole = (r: Role) => {
    setRole(r);
    navigate(ROLE_HOME[r]);
  };
  return (
    <header className="sticky top-0 z-40 bg-paper rule-b">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 min-h-[64px] flex items-center gap-3 lg:gap-4">
        <NavLink to="/request" className="shrink-0" aria-label="PartPing home">
          <Logo />
        </NavLink>
        <div className="hidden md:flex items-center gap-2 min-w-0">
          <Segmented
            size="sm"
            label="Role"
            value={role}
            options={[
              { value: "requester", label: "Requester" },
              { value: "holder", label: "Holder" },
              { value: "desk", label: "Network desk" },
            ]}
            onChange={switchRole}
          />
          {role === "holder" ? <HolderSelect /> : null}
        </div>
        <nav aria-label="Main" className="hidden 2xl:flex items-center gap-1 min-w-0">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => `px-2 py-1 text-[14px] font-semibold border-b-2 ${isActive ? "border-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden sm:block">
            <Clock />
          </div>
          <button className="btn btn-sm" onClick={() => setPaletteOpen(true)} aria-label="Open command palette (Ctrl+K)">
            <span className="mono text-[12px]">Ctrl K</span>
          </button>
          <button className="btn btn-sm 2xl:hidden" aria-expanded={navOpen} aria-controls="nav-sheet" onClick={() => setNavOpen(!navOpen)}>
            Menu
          </button>
        </div>
      </div>
      <AnimatePresence>
        {navOpen ? (
          <motion.div
            id="nav-sheet"
            className="2xl:hidden rule-t bg-paper"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-4 grid gap-4">
              <div className="sm:hidden">
                <Clock />
              </div>
              <div className="md:hidden flex flex-wrap items-center gap-2">
                <Segmented
                  size="sm"
                  label="Role"
                  value={role}
                  options={[
                    { value: "requester", label: "Requester" },
                    { value: "holder", label: "Holder" },
                    { value: "desk", label: "Desk" },
                  ]}
                  onChange={(r) => {
                    switchRole(r);
                    setNavOpen(false);
                  }}
                />
                {role === "holder" ? <HolderSelect /> : null}
              </div>
              <nav aria-label="Main (menu)" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {NAV.map((n) => (
                  <NavLink key={n.to} to={n.to} onClick={() => setNavOpen(false)} className={({ isActive }) => `btn justify-start ${isActive ? "btn-ink" : ""}`}>
                    {n.label}
                  </NavLink>
                ))}
              </nav>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="rule-t mt-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-4 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-ink-2">
        <span>Pilot network: businesses and stock are illustrative</span>
        <span>Messages to holders are previews inside the app. No SMS, WhatsApp or courier bookings are made.</span>
      </div>
    </footer>
  );
}
