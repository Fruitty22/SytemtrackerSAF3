// Key press (EKMS) rules, shared by the app and the server.
//
// Where a vehicle's key should be, from the vehicle's status in ARGUS:
//   WORKSHOP  VOR / WORKSHOP / an SVC STATUS that blocks the vehicle
//   ICT       on ICT
//   DUTY      out on TASKING (and the other deployments: SELF DRIVE, TLOAN, OVERSEAS)
//   null      nothing takes it out -> the key should be IN the key press
// The strongest wins: a vehicle on tasking that goes VOR is WORKSHOP.

// DETAIL: a key taken out by hand for an available vehicle (driver detail etc.) -
// not from its status, so it never counts as outstanding
export const KEY_CATEGORIES = ["DUTY", "DETAIL", "ICT", "WORKSHOP"];

// SERVICING / MAINTENANCE: today's calendar bookings of those kinds
const WORKSHOP_FIELDS = [
  "WORKSHOP",
  "VOR STATUS",
  "SVC STATUS",
  "SERVICING",
  "MAINTENANCE",
];
const DUTY_FIELDS = ["TASKING", "SELF DRIVE", "TLOAN", "OVERSEAS"];

const reasonText = (r) => `${r.field}: ${r.value}`;

// result = deployability(vehicle, ...) (the app's deployOf)
export function keyCategory(result) {
  const blocks = (result?.reasons ?? []).filter((r) => r.kind === "block");
  const pick = (fields) => blocks.filter((r) => fields.includes(r.field));
  for (const [category, fields] of [
    ["WORKSHOP", WORKSHOP_FIELDS],
    ["ICT", ["ICT"]],
    ["DUTY", DUTY_FIELDS],
  ]) {
    const hits = pick(fields);
    if (hits.length)
      return { category, reason: hits.map(reasonText).join(", ") };
  }
  return { category: null, reason: "" };
}

// Where the keys go for a calendar booking (an indent): null = the booking
// doesn't take vehicles out (a reminder)
export function keyCategoryForEvent(event) {
  if (event.kind === "tasking") return event.field === "ICT" ? "ICT" : "DUTY";
  if (event.kind === "servicing" || event.kind === "maintenance")
    return "WORKSHOP";
  return null;
}

// "in" | "out": where the key should be right now
export const expectedKeyState = (result) =>
  keyCategory(result).category ? "out" : "in";
