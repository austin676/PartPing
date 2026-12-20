// Time helpers. All times are epoch milliseconds; display is always Nagpur time (IST, UTC+05:30, no DST),
// computed with a fixed offset so results never depend on the host's time zone.

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const IST_OFFSET = 330 * MIN;

export interface IstParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  dow: number; // 0 = Sunday
}

export function istParts(ms: number): IstParts {
  const d = new Date(ms + IST_OFFSET);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    dow: d.getUTCDay(),
  };
}

/** Epoch ms for a wall-clock time in Nagpur. */
export function istTime(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute) - IST_OFFSET;
}

export function startOfIstDay(ms: number): number {
  const p = istParts(ms);
  return istTime(p.year, p.month, p.day);
}

/** Minutes since local midnight (0-1439.99). */
export function istMinuteOfDay(ms: number): number {
  return ((ms + IST_OFFSET) % DAY + DAY) % DAY / MIN;
}

/** Fractional hour of day in Nagpur. */
export function istHour(ms: number): number {
  return istMinuteOfDay(ms) / 60;
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function fmtTime(ms: number): string {
  const p = istParts(ms);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function fmtTimeSec(ms: number): string {
  const p = istParts(ms);
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

export function fmtDate(ms: number): string {
  const p = istParts(ms);
  return `${p.day} ${MONTHS[p.month - 1]}`;
}

export function fmtDayDate(ms: number): string {
  const p = istParts(ms);
  return `${DAYS[p.dow]} ${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

export function fmtIsoDate(ms: number): string {
  const p = istParts(ms);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function dayName(dow: number): string {
  return DAYS[dow] ?? "";
}

/** "1 h 25 min", "45 min", "3 d" */
export function fmtDuration(minutes: number): string {
  if (!Number.isFinite(minutes)) return "n/a";
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${pad(r)} min` : `${h} h`;
  }
  return `${Math.round(m / 1440)} d`;
}

/** "HH:MM" for a minute-of-day number. */
export function fmtMinuteOfDay(m: number): string {
  const mm = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(mm / 60))}:${pad(mm % 60)}`;
}

export function parseHhMm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** Indian digit grouping: 1850000 -> "18,50,000". */
export function fmtInr(n: number, opts: { prefix?: boolean } = {}): string {
  const neg = n < 0;
  const v = Math.round(Math.abs(n));
  const s = String(v);
  let out: string;
  if (s.length <= 3) out = s;
  else {
    const last3 = s.slice(-3);
    let rest = s.slice(0, -3);
    const groups: string[] = [];
    while (rest.length > 2) {
      groups.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) groups.unshift(rest);
    out = `${groups.join(",")},${last3}`;
  }
  return `${neg ? "-" : ""}${opts.prefix === false ? "" : "Rs "}${out}`;
}

/** Compact rupees: Rs 4.2 lakh, Rs 1.3 cr */
export function fmtInrCompact(n: number): string {
  const v = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (v >= 1e7) return `${sign}Rs ${(v / 1e7).toFixed(2)} cr`;
  if (v >= 1e5) return `${sign}Rs ${(v / 1e5).toFixed(1)} lakh`;
  return `${sign}${fmtInr(v)}`;
}
