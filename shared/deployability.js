// Is a vehicle deployable (AVA)? The same logic as the Excel criteria:
//
//   ANY BLOCKED   = any counted blocked-style field has text
//                   (VOR STATUS only counts when it is X)
//   ANY ITEM = N  = any counted maintenance item is N   (Y and blank pass)
//   AVA           = NOT (ANY BLOCKED OR ANY ITEM = N)    -> a NOR gate
//
// "Counted" means the field is not ignored:
//   - not disregarded for this vehicle's TYPE (Manage Disregards page), and
//   - for blocked-style fields, not ignored for THIS vehicle only
//     (vehicle.ignoredBlocks, set on Edit Blocked Vehicles)
import {
  BLOCK_FIELDS,
  DEPLOY_LABELS,
  DEPLOYED_FIELDS,
  MAINTENANCE_FIELDS,
  MAINTENANCE_LEVELS,
} from "./config.js";
import { eventField, isoDate, kindOf } from "./schedule.js";
import { normalizeTitle } from "./titles.js";
import { isNoValue, statusFromText, SVC_STATUS_FIELD } from "./values.js";

const isProblemLevel = (level) =>
  MAINTENANCE_LEVELS.some((l) => l.value === level && l.problem);

// Does this value in a blocked-style field take the vehicle out?
export function blocksVehicle(field, value) {
  const text = String(value ?? "").trim();
  // N, NO, NIL, NA, N/A, - mean "not on it" (e.g. TASKING: N)
  if (!text || isNoValue(text)) return false;
  // SVC STATUS saying the vehicle is fine ("Deployable", "AVA", "YES") doesn't block
  if (field.name === SVC_STATUS_FIELD && statusFromText(text)?.ok) return false;
  if (!field.blockValues) return true;
  // like the macro: VOR STATUS blocks when the value CONTAINS an X ("X", "X 22/9")
  return field.blockValues.some((b) =>
    text.toUpperCase().includes(b.toUpperCase()),
  );
}

// A dated entry (ICT) only counts between its From and Until dates, both
// inclusive. Either date may be blank (no start / no end).
//   "on"       counts today
//   "upcoming" From is after today - doesn't count yet
//   "ended"    Until is before today - doesn't count any more
export function blockWindow(record, today = isoDate()) {
  const from = record?.from || "";
  const until = record?.until || "";
  if (from && today < from) return "upcoming";
  if (until && today > until) return "ended";
  return "on";
}

// Disregards for a type. Types that differ only in spaces, case or punctuation
// are the same type ("VAMTAC  (CEREMONY)" = "VAMTAC (CEREMONY)"), as in the macro.
export function disregardsFor(disregards, type) {
  if (disregards?.[type]) return disregards[type];
  const key = normalizeTitle(type);
  if (!key) return [];
  const match = Object.keys(disregards ?? {}).find(
    (t) => normalizeTitle(t) === key,
  );
  return match ? disregards[match] : [];
}

// Returns { ava, status, tasking, reasons, blockRows, itemRows, scheduleRows }
//   reasons:  [{ field, value, kind: "block" | "maintenance", scheduled? }] - why it's NOT AVA
//   *Rows:    every field with its value, whether it's counted, and whether it blocks
//
// `scheduled` = calendar bookings that are on TODAY for this vehicle (see
// shared/schedule.js). A tasking booking counts like TASKING (so it can be
// ignored the same way); servicing / maintenance bookings always count.
export function deployability(
  vehicle,
  disregards = {},
  scheduled = [],
  today = isoDate(),
) {
  const byType = new Set(disregardsFor(disregards, vehicle.type));
  const byVehicle = new Set(vehicle.ignoredBlocks ?? []);

  // ignoredBy: "type" | "vehicle" | null
  // window: "on" | "upcoming" | "ended" (only dated fields such as ICT have dates)
  const blockRows = BLOCK_FIELDS.map((field) => {
    const record = vehicle.blocks?.[field.name];
    const value = String(record?.value ?? "").trim();
    const from = record?.from || "";
    const until = record?.until || "";
    const window = blockWindow(record, today);
    const ignoredBy = byVehicle.has(field.name)
      ? "vehicle"
      : byType.has(field.name)
        ? "type"
        : null;
    const counted = !ignoredBy;
    return {
      field: field.name,
      value,
      from,
      until,
      window,
      counted,
      ignoredBy,
      blocks: counted && window === "on" && blocksVehicle(field, value),
    };
  });

  const itemRows = MAINTENANCE_FIELDS.map((field) => {
    const value = vehicle.maintenance?.[field]?.level ?? "";
    const ignoredBy = byType.has(field) ? "type" : null;
    const counted = !ignoredBy;
    return {
      field,
      value,
      counted,
      ignoredBy,
      blocks: counted && isProblemLevel(value),
    };
  });

  const scheduleRows = scheduled
    .filter((e) => kindOf(e.kind).effect !== "none")
    .map((e) => {
      const kind = kindOf(e.kind);
      const field = eventField(e);
      const value =
        String(
          (kind.key === "tasking" ? e.tasking || e.title : e.title) ?? "",
        ).trim() || kind.label.toUpperCase();
      const ignoredBy =
        kind.key === "tasking"
          ? byVehicle.has(field)
            ? "vehicle"
            : byType.has(field)
              ? "type"
              : null
          : null;
      return {
        field,
        value,
        counted: !ignoredBy,
        ignoredBy,
        blocks: !ignoredBy,
        eventId: e.id,
        event: e,
      };
    });

  const reasons = [
    ...blockRows.filter((r) => r.blocks).map((r) => ({ ...r, kind: "block" })),
    ...scheduleRows
      .filter((r) => r.blocks)
      .map(({ event, ...r }) => ({ ...r, kind: "block", scheduled: true })),
    ...itemRows
      .filter((r) => r.blocks)
      .map((r) => ({ ...r, kind: "maintenance" })),
  ];
  const ava = reasons.length === 0;
  // status, strongest first:
  //   "unavailable"  VOR / workshop / SVC STATUS / standby / a servicing booking
  //                  (any blocked field that isn't a deployment) - even if it's
  //                  also on a tasking: it can't go out
  //   "deployed"     out on TASKING / SELF DRIVE / TLOAN / OVERSEAS / ICT
  //                  (DEPLOYED_FIELDS); a maintenance item at N is still listed
  //                  as a reason, but the vehicle is out on the job
  //   "unavailable"  only maintenance items at N
  //   "available"    nothing at all
  const deployedBy = reasons.filter(
    (r) => r.kind === "block" && DEPLOYED_FIELDS.includes(r.field),
  );
  const heldBack = reasons.some(
    (r) => r.kind === "block" && !DEPLOYED_FIELDS.includes(r.field),
  );
  const status = ava
    ? "available"
    : heldBack
      ? "unavailable"
      : deployedBy.length
        ? "deployed"
        : "unavailable";
  // the TASKING value when the vehicle is on a (counted) tasking, else ""
  const tasking =
    reasons.find((r) => r.kind === "block" && r.field === "TASKING")?.value ??
    "";
  return { ava, status, tasking, reasons, blockRows, itemRows, scheduleRows };
}

// label and chip colour for a status
export const STATUS_STYLE = {
  available: { color: "success" },
  deployed: { color: "info" },
  unavailable: { color: "error" },
};

// Any blocked-style field filled in (counted or not) and in force today -
// "is it on the blocked list?" An ICT that has ended (or not started yet)
// doesn't put it on the list.
export const hasBlockRecord = (vehicle) => {
  const today = isoDate();
  return Object.values(vehicle.blocks ?? {}).some(
    (entry) =>
      String(entry?.value ?? "").trim() && blockWindow(entry, today) === "on",
  );
};

// "8 Dec 2026" / "8 Dec - 20 Dec 2026" / "from 8 Dec 2026" / "until 20 Dec 2026"
const shortDate = (iso, withYear = true) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return String(iso);
  const month = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][m - 1];
  return withYear ? `${d} ${month} ${y}` : `${d} ${month}`;
};
export function blockDatesText(record) {
  const from = record?.from || "";
  const until = record?.until || "";
  if (from && until)
    return `${shortDate(from, from.slice(0, 4) !== until.slice(0, 4))} - ${shortDate(until)}`;
  if (from) return `from ${shortDate(from)}`;
  if (until) return `until ${shortDate(until)}`;
  return "";
}

export const statusLabel = (status) =>
  ({
    available: DEPLOY_LABELS.yes,
    deployed: DEPLOY_LABELS.deployed,
    unavailable: DEPLOY_LABELS.no,
  })[status] ?? status;

// "TASKING: XCA" / "AIRCON (N)" - one reason as text
export const reasonText = (r) =>
  r.kind === "maintenance" ? `${r.field} (N)` : `${r.field}: ${r.value}`;
