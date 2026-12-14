// What the assistant knows about the app: every page and how to use it.
// Keep this in step with the app when you add or change a page - the
// assistant only knows what is written here (plus the live data it looks up).
import {
  DEPLOY_LABELS,
  DEPLOYED_FIELDS,
  SCHEDULE_KINDS,
} from "../shared/config.js";

export const HELP_GUIDE = `
# Fleet Admin Dashboard - user guide

## Nodes
- The site has separate nodes: KHATIB, KRANJI, MANDAI HILL, LTC, HQ, ALPHA, CHARLIE, CSC. Each node has its own
  accounts, vehicles, Excel imports, criteria, disregards, bookings, Remove all and Undo. Nobody in one node can
  see another node.
- First page: pick your node, then log in. The node is shown at the top of every page.
- Change node: menu at the top right (person icon) -> Change node (you log in again in the other node).
- The Super Admin (the "admin" account in KHATIB) can enter every node: click the node name at the top -> pick a node.
  The Super Admin sets up a new node by entering it and creating its Admin on the Accounts page.

## Accounts and roles
- Super Admin: the "admin" account in KHATIB; an Admin in every node and can switch between nodes.
- Admin: sees every vehicle and every page of their own node, imports the Excel files, manages accounts and criteria.
- Fleet Commander: sees and edits only the vehicles of their own worksheet(s).
- Sign up: in KHATIB the first account ever created became the Admin; everyone who signs up is a Fleet Commander.
  A node's Admins are created by the Super Admin (Accounts page -> Add account -> Role: Admin).
- Menu at the top right (person icon): My account (change display name / username), Change password,
  My worksheet (claim your sheet), Log out.
- On a phone, the sidebar is hidden: tap the ☰ button at the top left to open the menu.

## Vehicle status (how AVAILABLE / NOT AVAILABLE is worked out - same as the Excel criteria)
- ${DEPLOY_LABELS.yes}: nothing stops the vehicle.
- ${DEPLOY_LABELS.deployed}: out on a counted ${DEPLOYED_FIELDS.join(", ")} field (or a tasking booking). The vehicle is fine, just in use.
- ${DEPLOY_LABELS.no}: any other reason - VOR STATUS contains X, STANDBY has text, a maintenance item is N,
  or a servicing / maintenance booking is on today.
- Blocked fields (free text: TASKING, SELF DRIVE, TLOAN, OVERSEAS, STANDBY, VOR STATUS, plus any added as Blocked):
  any text blocks the vehicle; VOR STATUS only blocks when it contains an X.
- Maintenance items (Y / N: AVI SLIP, VC STICKER, MLC, P-PLATE, TYRES, AIRCON, IVC...): only N blocks; Y and blank pass.
- Disregards: a criteria can be IGNORED for a whole vehicle type (Manage Disregards page), e.g. VAMTAC (CEREMONY)
  ignores P-PLATE and CANOPY. A blocked field can also be ignored for ONE vehicle (switch on Edit Blocked Vehicles).

## Pages (sidebar)
The sidebar is in 4 groups (click a group name to fold/unfold it; the group you're in stays open):
- Fleet: Manage Vehicles, Serviceable Vehicle, Tasking
- Update Status: Edit Maintenance Level, Edit Blocked Vehicles, Key Press (KHATIB)
- Dashboards: Fleet Commander Dashboard, NC Dashboard (Admin)
- Settings: Manage Disregards, Manage Criteria (Admin), Accounts (Admin) - folded by default
### Manage Vehicles (everyone)
- Summary boxes (AVAILABLE, DEPLOYED, UNAVAILABLE, blocked, items N) and the full vehicle table.
- Filters: MID, type, status, Reason (e.g. "AIRCON (N)", "TASKING: DETAIL"), commander.
- Add a vehicle: "+ Add vehicle" -> MID, type, remarks (Admin can choose who manages it) -> Save.
- Edit: pencil icon on a row (MID, type, remarks). Delete: bin icon, or tick rows -> Delete selected.
- Click a vehicle row to open its details: status and why, blocked fields (who set them, when),
  maintenance items, bookings, remarks, with buttons to edit each part or book it.
- Admin only: tick vehicles -> "Assign to" an account. "Import from Excel" and "Remove all vehicles" are in the
  "⋯" (More actions) button next to Refresh. Everyone: "Export to Excel".
- Admin: worksheet tabs above the table (All, one per commander's worksheet, Unassigned) - click one to show only
  that worksheet's vehicles, like clicking a sheet tab in Excel.
- Click a stat box (AVAILABLE / DEPLOYED / UNAVAILABLE) to filter by it; click it again to show everything.
- Filters are remembered on that browser (Manage Vehicles and Serviceable Vehicle keep their own); "Clear filters" resets them.
- "View: Calendar" switches the table to the booking calendar (see Calendar).

### Calendar (Manage Vehicles -> View: Calendar)
- Book: drag across days, or "+ Booking", or New booking in a day's panel -> kind, title, dates, optional times,
  vehicles, notes -> Create. Kinds: ${SCHEDULE_KINDS.map((k) => k.label).join(", ")}.
- While a booking is on (start to end date, whole days) its vehicles change status automatically:
  Tasking -> DEPLOYED (shown as TASKING / SELF DRIVE / TLOAN / OVERSEAS), Servicing / Maintenance -> UNAVAILABLE,
  Other / reminder -> no change. They go back by themselves when it ends.
- Click a booking to edit or delete it; drag it to move it (phones: press and hold, then drag).
- Click a day to see how many vehicles are AVAILABLE / DEPLOYED / UNAVAILABLE that day and why.
- Dashed bars = statuses set on vehicles with no booking; "Put on the calendar" turns one into a dated booking.

### Serviceable Vehicle (everyone)
- Read-only availability overview with filters (MID, status, reason, type, blocked). Click a vehicle to see why.

### Tasking (everyone)
- Vehicles on tasking grouped by the TASKING value (count, types, MIDs), plus a "Not available because" table.

### Edit Maintenance Level (everyone)
- Pick a vehicle type and MID (search box - matching vehicles glow), tick items, choose Y or N in the bar at the
  bottom of the screen (it follows you down the list), add a remark, Apply. A green message shows the vehicle's new status.
- Items are grouped: Documents (AVI SLIP, VC STICKER, MLC, P-PLATE, KEY/FUEL TAG), Body (CANOPY, CUSHION COVER,
  SEATS CONDITION, CLEANINESS), Safety (SAFETY BELTS / STRAP, FE, WHEEL-CHOKE, TYRES), Equipment (BII TOOL, AIRCON, IVC, IVC 2).
  Each heading shows how many are at N.
- Blank items that count glow RED ("blank - needs Y / N"), and vehicles with them glow red in the list with an
  "x blank" badge. Show: "With blank items" lists only those. Items disregarded for the type are left alone.
- Clear one item (red bin button on its row) or all. Items ignored for the vehicle's type are marked.

### Edit Blocked Vehicles (everyone)
- Pick a vehicle, tick fields (TASKING, OVERSEAS, VOR STATUS...), type a value (suggestions show values in use
  today), Apply. Clear a field to unblock it.
- ICT has "ICT from" / "ICT until" dates: it only blocks between them and stops by itself after Until.
- Each field has a switch to count / ignore it for THIS vehicle only ("Edit what counts").
- MASS BLOCK: tick the boxes next to several MIDs in the list (or the box at the top to tick every vehicle shown,
  e.g. after picking a vehicle type). The right side then changes all of them at once: 1. pick the fields,
  2. type the value (+ ICT dates), then "Block N vehicles" - or "Clear ... on N" to unblock that field on all.
  It warns if some already have a value (it gets replaced). The key press asks once for all their keys.
  "Untick all" / "Done" goes back to one vehicle at a time.

### Fleet Commander Dashboard (everyone)
- Your own fleet: available / deployed / on tasking / unavailable totals, readiness %, tasking groups,
  per-type table, not available (and why), blocked fields, items N.
- "To do": how many vehicles were checked (updated) in the last 14 days, plus jobs to click: vehicles with an
  item at N, vehicles not updated in 14+ days, vehicles with blank items (disregarded items don't count).
- "What's holding vehicles back": the top reasons vehicles are unavailable and how many of them the top 3 cover.
- When every vehicle is ready: "All N vehicles ready. Nice work."

### Manage Disregards (everyone)
- Pick a vehicle type, tick the criteria to IGNORE for that type, Save. Shows who changed it last.
  Applies to every vehicle of that type.

### Manage Criteria (Admin)
- The list of criteria (like the workbook's CriteriaConfig sheet): each column is Maintenance (Y/N),
  Blocked vehicle (free text) or Not a criteria. Reclassify with the drop-down, remove, add, or reset to defaults.

### NC Dashboard (Admin)
- The commander dashboard for the whole fleet; switch to any commander or Unassigned.

### Accounts (Admin)
- Add, edit, reset password, change role, link worksheets, delete (and move their vehicles). Deleted accounts can be restored.
- Worksheets section: every worksheet, its vehicles and who manages it. "Rename / hand over" renames a worksheet
  everywhere and (optionally) hands it and its vehicles to the next Fleet Commander - e.g. when a commander changes.
  Excel files that still use the old tab name keep importing into the renamed worksheet.

### Key Press (KHATIB only, beta)
- The KTN EKMS key presses: 4 boxes (KHATIB CAMP_28, 29, 30, 31), 84 slots each. Each vehicle's key has a box and slot.
- KEY IN = the key is in the key press. KEY OUT = it's out; the vehicle's Remarks from Manage Vehicles are copied onto it.
- Where the key should be comes from the vehicle's status: WORKSHOP (VOR, WORKSHOP, SVC STATUS that blocks, or a
  servicing / maintenance booking today), ICT, DUTY (tasking, self drive, TLOAN, overseas). Anything else: key IN.
- DETAIL: an AVAILABLE vehicle's key taken out by hand (driver / vehicle detail) - it never counts as outstanding.
- Boxes at the top: Key slots taken (of 336), Key in (= slots taken - key out), Key out, Outstanding.
  Each box (CAMP_28...) shows "slots with key in / slots taken" and a map of every slot: green = in, amber = out,
  dashed = empty, red edge = outstanding. Click a square to find that vehicle. DUTY / DETAIL / ICT / WORKSHOP boxes count keys out.
- Outstanding = the key press doesn't match Manage Vehicles. Every day: make Outstanding 0, then "Mark today's check done".
- Key out by hand: All slots tab (search for the MID) -> "Key out" -> it shows which box and slot to take the key
  from -> pick Out for (DETAIL for an available vehicle) -> remarks -> Key out. "Key in" when it's back.
- When a vehicle's status changes (Edit Blocked, the vehicle pop-up or this assistant), ARGUS asks whether its key
  was taken out / put back before saving: Yes (save + record the key), Not yet (save only), Cancel.
- When a vehicle is indented (a new calendar booking), it lists each vehicle's box and slot and asks to key them out.
- Tabs: Outstanding, Keys out, All slots, History (every key in / out, daily check, slot edit and on/off switch:
  who and when). A search bar filters every tab (MID, type, remarks, CAMP_31, slot...).
- Super Admin: "Set all key slots from Manage Vehicles" (first-time setup), "Edit a slot" on All slots, and the
  BETA switch "Key Press on / off" (off hides the page from commanders and stops the key questions).

## Tips and updates
- Some pages show a one-line tip; "Got it" hides it for good.
- "A new version of ARGUS is ready - Reload" appears when an update has gone live: press Reload.

## Importing Excel (Admin): Manage Vehicles -> Import from Excel
One import does everything the Excel macros used to do - no need to import into the macro workbook first.
1. Choose files: select the commanders' own Excel files (several at once) or one whole workbook.
   A commander's own file is named after the file, like the macro's Import File.
2. Check files: every sheet gets the macro's File Check (SOP) report - MID column, Vehicle Type column,
   duplicate MIDs, rows missing MID or type, unrecognized columns. Click the result chip for the full report.
   Column titles are standardised automatically ("Veh No. (MID)" = MID, "Type of Vehicle" = VEHICLE TYPE,
   "WHEEL -CHOKE" = WHEEL-CHOKE, small typos allowed). Choose which account gets each sheet; rename a sheet if needed;
   "Change" fixes the columns by hand.
3. Scan criteria: new columns are listed; tick them and choose Add as Maintenance, Add as Blocked,
   Not a criteria, or Skip for now. Saved for every future import.
4. Review & import: see how many are new / different / the same, vehicles no longer in the files
   (tick to delete), what to do with MIDs already in the app (Update is recommended), then Import.
   An import can be undone straight afterwards ("Undo this import").
- Report sheets the macros made (Dashboard, MID Details, Fleet Dashboard, BlockedVehicles) are not imported by default.
- If the workbook has CriteriaConfig / DisregardConfig sheets, their classifications and disregard rules can be used.

## Worksheets (Fleet Commanders)
- Menu at the top right -> My worksheet -> pick your sheet -> "This sheet is mine". Its Unassigned vehicles move
  to you, and future imports send that sheet to you. If your name is in a shared sheet name you can share it.

## Exporting
- Manage Vehicles -> Export to Excel downloads the vehicles you can see.

## This assistant (robot button, bottom right)
- Answers how-to questions, looks up live fleet data, and can prepare changes (set a blocked field, set a Y/N item,
  edit remarks/type, add a vehicle, make a booking). Every change is shown as a card and is only saved when
  the user presses Confirm. It cannot delete vehicles or change accounts.
- Key press (KHATIB): "where is the key for 21717?", "which keys are out?", "outstanding keys", "key press summary",
  "key out 22028 for detail", "key in 22028" (key in / out are cards to confirm too).
- Things to type: "how many vehicles are unavailable?", "which 6 TON GS are down?", "why is 21714 unavailable?",
  "set 21714 aircon N", "put 21717 on tasking XCA", "clear VOR on 21718", "book 21714 for tasking XCA tomorrow",
  "book 21714 servicing 12/11 to 14/11".
- Loose wording is fine: short forms and Singlish ("hw many veh got prob ah", "5t", "cdr", "tmr", "rosak", "anot")
  and spelling mistakes in types, names and fields ("vamtacc", "jungwo", "aircond") are understood.
- Open questions get a health check with priorities: "how's the fleet?", "what should I fix first?", "any issues?",
  "how is Jungwoo's fleet?" -> readiness, quick wins (vehicles ONE fix away from available), the biggest blocker,
  lowest readiness by commander / type, not updated for 14+ days, blank items, ended ICT still set, outstanding keys,
  bookings in the next 7 days. Follow up with "list all the quick wins" or "which were not updated for 14 days?".
- Vague requests get a question back with buttons to tap instead of a guess: "fix 38372" / "unblock 21714" (one
  button per thing stopping it), "block 22030" (which field?), "set aircon N" (on which vehicle?).
`;
