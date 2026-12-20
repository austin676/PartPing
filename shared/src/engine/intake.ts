// Module 1: intake. Validates a "line down" request and returns typed, field-level errors for inline display.
import { PART_BY_ID } from "../data/catalogue.ts";
import type { Holder, Identification } from "../types.ts";
import { DAY, HOUR, MIN } from "../util/time.ts";
import { identify } from "./identify.ts";

export type IntakeField = "factoryId" | "partText" | "machineId" | "qty" | "lineDownAt" | "costPerHour" | "deadlineAt";

export interface IntakeError {
  field: IntakeField;
  code: string;
  message: string;
}

export interface IntakeInput {
  factoryId: string;
  partText: string;
  partId?: string | null;
  machineId?: string | null;
  qty: number;
  lineDownAt: number;
  costPerHour: number;
  deadlineAt: number;
}

export interface IntakeOk {
  ok: true;
  value: IntakeInput & { partId: string };
  identification: Identification;
}

export interface IntakeFail {
  ok: false;
  errors: IntakeError[];
  identification: Identification | null;
}

export function validateIntake(input: IntakeInput, ctx: { now: number; factories: Map<string, Holder> }): IntakeOk | IntakeFail {
  const errors: IntakeError[] = [];
  const factory = ctx.factories.get(input.factoryId);
  if (!factory || factory.kind !== "factory") errors.push({ field: "factoryId", code: "unknown-factory", message: "Pick your factory from the list." });

  let identification: Identification | null = null;
  let partId: string | null = null;
  const text = (input.partText ?? "").trim();
  if (input.partId) {
    if (!PART_BY_ID[input.partId]) errors.push({ field: "partText", code: "unknown-part", message: "That part is not in the catalogue." });
    else {
      partId = input.partId;
      identification = identify(text || PART_BY_ID[input.partId]!.mpn);
      if (identification.partId !== partId) identification = { ...identification, partId, confidence: 1, matchedOn: "picked from list" };
    }
  } else if (text.length < 2) {
    errors.push({ field: "partText", code: "empty", message: "Type the part number as printed on the old part, or pick a machine." });
  } else {
    identification = identify(text);
    if (!identification.partId) errors.push({ field: "partText", code: "no-match", message: `No confident match for "${text}". Pick one of the suggestions.` });
    else partId = identification.partId;
  }

  if (input.machineId && factory && !factory.machines.some((m) => m.id === input.machineId))
    errors.push({ field: "machineId", code: "unknown-machine", message: "That machine is not on this factory's list." });

  if (!Number.isInteger(input.qty) || input.qty < 1) errors.push({ field: "qty", code: "qty-min", message: "Quantity must be a whole number, at least 1." });
  else if (input.qty > 50) errors.push({ field: "qty", code: "qty-max", message: "For more than 50, raise a purchase order instead." });

  if (!Number.isFinite(input.lineDownAt)) errors.push({ field: "lineDownAt", code: "invalid", message: "Enter when the line stopped." });
  else if (input.lineDownAt > ctx.now + MIN) errors.push({ field: "lineDownAt", code: "future", message: "Line-down time cannot be in the future." });
  else if (input.lineDownAt < ctx.now - 3 * DAY) errors.push({ field: "lineDownAt", code: "too-old", message: "Line-down time is more than 3 days ago. Check the date." });

  if (!Number.isFinite(input.costPerHour) || input.costPerHour < 500) errors.push({ field: "costPerHour", code: "cost-min", message: "Cost per hour must be at least Rs 500." });
  else if (input.costPerHour > 1_000_000) errors.push({ field: "costPerHour", code: "cost-max", message: "Cost per hour looks too high (over Rs 10 lakh)." });

  if (!Number.isFinite(input.deadlineAt)) errors.push({ field: "deadlineAt", code: "invalid", message: "Pick a deadline, such as the end of the shift." });
  else if (input.deadlineAt <= ctx.now + 15 * MIN) errors.push({ field: "deadlineAt", code: "past", message: "Deadline must be at least 15 minutes from now." });
  else if (input.deadlineAt > ctx.now + 72 * HOUR) errors.push({ field: "deadlineAt", code: "too-far", message: "Deadline is more than 3 days away: this is not a line-down request." });

  if (errors.length || !partId) return { ok: false, errors, identification };
  return { ok: true, value: { ...input, partText: text || PART_BY_ID[partId]!.mpn, partId }, identification: identification! };
}
