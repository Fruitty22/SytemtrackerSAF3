import { keyCategory } from "../../../shared/keys.js";

// mid -> { press, pressId, slot, type, keys, fuelTag }
export function slotIndex(presses) {
  const map = new Map();
  for (const p of presses ?? [])
    for (const s of p.slots)
      map.set(s.mid, { ...s, press: p.name, pressId: p.id });
  return map;
}

// The vehicle as it will be after a PATCH (blocks / ignoredBlocks), to see where its key should go
export function applyPatch(vehicle, patch) {
  const next = { ...vehicle };
  if (patch?.blocks) {
    next.blocks = { ...(vehicle.blocks ?? {}) };
    for (const [field, entry] of Object.entries(patch.blocks)) {
      const value =
        entry === null
          ? ""
          : typeof entry === "string"
            ? entry
            : String(entry?.value ?? "");
      if (value.trim())
        next.blocks[field] = {
          ...(next.blocks[field] ?? {}),
          value: value.trim(),
        };
      else delete next.blocks[field];
    }
  }
  if (Array.isArray(patch?.ignoredBlocks))
    next.ignoredBlocks = patch.ignoredBlocks;
  return next;
}

// Where ARGUS says the key should be, vs where the key press says it is.
// rows: one per key-press vehicle that's in the fleet
export function keyRows({
  presses,
  state,
  vehicles,
  deployOf,
  events = [],
  today = "",
}) {
  // vehicles with a booking (indent) that's on now or coming up: their key may
  // already be out for it
  const booked = new Set();
  for (const e of events) {
    if (
      (e.kind === "tasking" ||
        e.kind === "servicing" ||
        e.kind === "maintenance") &&
      (e.end || e.start) >= today
    ) {
      for (const id of e.vehicleIds ?? []) booked.add(id);
    }
  }
  const byMid = new Map(vehicles.map((v) => [v.mid, v]));
  const rows = [];
  for (const p of presses ?? []) {
    for (const s of p.slots) {
      const v = byMid.get(s.mid);
      const want = v
        ? keyCategory(deployOf(v))
        : { category: null, reason: "" };
      const rec = state?.[s.mid] ?? { state: "in" };
      const expected = want.category ? "out" : "in";
      rows.push({
        id: `${p.id}-${s.slot}`,
        pressId: p.id,
        press: p.name,
        slot: s.slot,
        mid: s.mid,
        type: s.type,
        keys: s.keys,
        fuelTag: s.fuelTag,
        vehicle: v ?? null,
        expected,
        category: want.category,
        reason: want.reason,
        recorded: rec.state,
        recordedCategory: rec.category ?? null,
        recordedReason: rec.reason ?? "",
        // Remarks in Manage Vehicles now, and what was copied when the key went out
        remarks: v?.remarks ?? "",
        recordedRemarks: rec.remarks ?? "",
        at: rec.at ?? null,
        by: rec.by ?? "",
        // the double check: the key press must agree with Manage Vehicles
        // ...except a key out on DETAIL, or out early for a coming booking
        outstanding:
          !!v &&
          expected !== rec.state &&
          !(
            rec.state === "out" &&
            expected === "in" &&
            (rec.category === "DETAIL" || booked.has(v.id))
          ),
        booked: !!v && booked.has(v.id),
      });
    }
  }
  return rows;
}
