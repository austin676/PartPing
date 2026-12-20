import type { HolderSummary, XY } from "@partping/shared";
import type { Origin } from "./model.ts";

export interface MapLabel {
  id: string;
  text: string;
  sub?: string;
  strong?: boolean;
}

export interface MapProps {
  holders: HolderSummary[];
  /** the factory with the line down (rings spread from here) */
  origin?: (Origin & { id: string; name: string; down: boolean }) | null;
  /** hour of day for travel times (rings) */
  hour?: number;
  /** animated ring front in minutes; null hides rings */
  ringMinutes?: number | null;
  /** holders to emphasise (options) */
  highlight?: Set<string>;
  /** holders that light up (yellow) */
  lit?: Set<string>;
  labels?: MapLabel[];
  route?: XY[] | null;
  runner?: XY | null;
  selectedId?: string | null;
  onSelect?: (holderId: string) => void;
  /** other open requests to mark (network desk) */
  requests?: { id: string; x: number; y: number; label: string }[];
  height?: number;
  /** focus point for the camera */
  focus?: XY | null;
  zoom?: number;
  traffic?: boolean;
  ariaLabel: string;
}
