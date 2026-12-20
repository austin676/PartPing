// Module 9: fallback. When nothing confirms: equivalents with a caveat, a repair-shop rewind or refurbish
// with a lead time, a temporary workaround note, and the nearest out-of-area dealer.
import { OUT_OF_AREA_DEALERS } from "../data/geography.ts";
import { PART_BY_ID, partLabel } from "../data/catalogue.ts";
import type { Family, Holder, SearchOption } from "../types.ts";
import { reach } from "./reach.ts";

export interface FallbackPlan {
  equivalents: { optionId: string; holderName: string; label: string; caveat: string; minutes: number; pInTime: number }[];
  repair: { holderId: string; holderName: string; service: string; leadHours: number; minutes: number; note: string }[];
  workaround: string;
  outOfArea: { name: string; town: string; km: number; hours: number; phone: string };
  summary: string;
}

const REPAIR_SERVICE: Partial<Record<Family, { service: string; leadHours: number; note: string }>> = {
  bearing: { service: "Press out and fit a bearing from their stock; check the housing for wear", leadHours: 1.5, note: "Bring the shaft or housing; they press-fit on site" },
  "motor-part": { service: "Rewind or recondition the motor", leadHours: 10, note: "Overnight rewind for small motors; same-day capacitor and brush swaps" },
  coupling: { service: "Re-bore a hub or fit a cut-to-size spider", leadHours: 3, note: "Needs the old hub for the bore size" },
  "oil-seal": { service: "Fit a seal from loose stock, polish the shaft land", leadHours: 1.5, note: "Bring the shaft if it can come out" },
  "solenoid-valve": { service: "Overhaul the valve: clean spool, new O-rings, test the coil", leadHours: 3, note: "Works for sticking spools; not for a burnt coil" },
  cylinder: { service: "Re-seal the cylinder with a seal kit", leadHours: 4, note: "Bring the cylinder; scored barrels need replacement" },
  contactor: { service: "Clean and dress the contacts, replace the coil if open", leadHours: 2, note: "Temporary until a new contactor arrives" },
  "timing-belt": { service: "No repair for a broken timing belt; can check pulleys and tension", leadHours: 1, note: "Use an equivalent belt" },
};

const WORKAROUND: Record<Family, string> = {
  bearing: "If the noise is a growl, not a knock, run at reduced speed with a grease top-up for up to 2 h while the part comes. Stop at once if it gets hot to touch.",
  "v-belt": "On a multi-belt drive, run on the remaining belts at reduced load. On a single-belt drive, a one-size-off belt with the motor slid to the end of its base works for a shift.",
  "timing-belt": "No safe run without the belt. Use the time to check pulley teeth and the tensioner so the new belt goes on in one go.",
  "prox-sensor": "If the sensor is not a safety device, run the station in manual mode with an operator confirming position. Never bridge a safety sensor.",
  "photo-sensor": "If not a safety device, run with an operator watching the station and a manual reject. Never bridge a light curtain or guard sensor.",
  "solenoid-valve": "Swap the valve from a less critical machine on the same manifold, or operate the manual override for a supervised short run.",
  cylinder: "Lock the cylinder in its working position mechanically if the cycle allows, or borrow one from an idle machine of the same bore and stroke.",
  fitting: "Cut back the tube and re-seat it, or use a straight union from another line. Fittings are cheap: any dealer can deliver in under an hour.",
  contactor: "Move the load to a spare contactor of equal or higher rating in the panel. Only a licensed electrician should do this.",
  relay: "Borrow a relay of the same coil voltage from a non-critical circuit in the same panel.",
  "motor-part": "For a failed capacitor, a same-voltage unit within +/-10% uF runs the motor for a shift. For a fan, run with a pedestal fan on the motor body and watch temperature.",
  coupling: "A worn spider can be turned around or shimmed for a few hours. Check alignment before restarting.",
  "oil-seal": "For a slow weep, run with a drip tray and top up oil hourly. A gushing seal must be replaced before running.",
};

export interface FallbackInput {
  partId: string;
  factory: Holder;
  holders: Holder[];
  options: SearchOption[];
  now: number;
}

export function buildFallback(input: FallbackInput): FallbackPlan {
  const part = PART_BY_ID[input.partId];
  const family: Family = part?.family ?? "bearing";
  const equivalents = input.options
    .filter((o) => o.fit === "caveat")
    .slice(0, 3)
    .map((o) => ({
      optionId: o.id,
      holderName: o.holderName,
      label: `${o.brand ? `${o.brand} ` : ""}${o.mpn}`,
      caveat: o.caveat ?? "Fits with a caveat",
      minutes: o.outlook.p50,
      pInTime: o.outlook.pInTime,
    }));
  const svc = REPAIR_SERVICE[family];
  const repair = svc
    ? input.holders
        .filter((h) => h.kind === "repair")
        .map((h) => {
          const r = reach({ holder: h, factory: input.factory, now: input.now, partId: input.partId });
          const m = r.modes.find((x) => x.mode === "runner" && x.available) ?? r.modes.find((x) => x.available);
          return { h, r, minutes: m?.minutes ?? 999 };
        })
        .filter((x) => x.r.open)
        .sort((a, b) => a.minutes - b.minutes)
        .slice(0, 2)
        .map((x) => ({ holderId: x.h.id, holderName: x.h.name, service: svc.service, leadHours: svc.leadHours, minutes: x.minutes, note: svc.note }))
    : [];
  const ooa = [...OUT_OF_AREA_DEALERS].sort((a, b) => a.hours - b.hours)[0]!;
  const summary = equivalents.length
    ? `${equivalents.length} equivalent${equivalents.length > 1 ? "s" : ""} with a caveat can still restart the line.`
    : repair.length
      ? `No stock nearby. ${repair[0]!.holderName} can ${svc!.service.toLowerCase()} in about ${repair[0]!.leadHours} h.`
      : `No stock nearby. Nearest out-of-area dealer is ${ooa.town}, about ${ooa.hours} h by road.`;
  return {
    equivalents,
    repair,
    workaround: WORKAROUND[family],
    outOfArea: { name: ooa.name, town: ooa.town, km: ooa.km, hours: ooa.hours, phone: ooa.phone },
    summary: part ? `${partLabel(part)}: ${summary}` : summary,
  };
}
