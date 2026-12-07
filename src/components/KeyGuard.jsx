import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import { useVehicles } from "../data/VehiclesContext";
import { keyCategory, keyCategoryForEvent } from "../../shared/keys.js";
import { applyPatch, slotIndex } from "../scenes/keys/keyData";
import { CATEGORY_COLOR } from "../scenes/keys/KeyChips";

const pressName = (s) => s.press.replace("KHATIB ", "");

// Asks about keys before a change is saved:
//  - a vehicle's status change that moves it in / out of DUTY / ICT / WORKSHOP
//  - a new booking (an indent) for vehicles whose keys are in the key press
// It always says which key press (box) and slot the key is in.
// Yes -> save + record the keys; Not yet -> save, the key stays as it is; Cancel -> nothing is saved.
export default function KeyGuard() {
  const { keys, vehicles, setSaveGuard, setEventGuard, deployPreview, moveKey } = useVehicles();
  const [ask, setAsk] = useState(null);
  const slots = useMemo(() => slotIndex(keys.presses), [keys.presses]);
  const live = useRef({});
  live.current = { slots: keys.enabled ? slots : new Map(), state: keys.state, deployPreview, vehicles, moveKey };
  const prompt = (q) => new Promise((resolve) => setAsk({ ...q, resolve }));

  useEffect(() => {
    // ---- a vehicle's status is changing
    setSaveGuard(async (before, patch) => {
      if (!patch?.blocks && !patch?.ignoredBlocks) return null;
      const { slots: index, state, deployPreview: preview } = live.current;
      const slot = index.get(before.mid);
      if (!slot) return null;
      const next = keyCategory(preview(applyPatch(before, patch)));
      const to = next.category ? "out" : "in";
      const rec = state?.[before.mid];
      const recorded = rec?.state ?? "in";
      // the key press already shows the key where it should be: nothing to ask
      if (recorded === to && (to === "in" || rec?.category === next.category)) return null;
      // out on a DETAIL and the status says "in": the detail carries on, nothing to ask
      if (recorded === "out" && to === "in" && rec?.category === "DETAIL") return null;
      const record = (saved) =>
        live.current.moveKey({
          mid: before.mid,
          to,
          category: next.category,
          reason: next.reason,
          remarks: to === "out" ? saved?.remarks || next.reason : "",
          note: "Recorded when the status changed",
        });
      // already out, only the reason changed (e.g. DETAIL -> DUTY): update it, no question
      if (recorded === "out" && to === "out") return { after: record };
      const answer = await prompt({
        kind: "status",
        to,
        items: [{ mid: before.mid, type: before.type, slot }],
        category: next.category,
        remarks: patch.remarks ?? before.remarks ?? next.reason,
      });
      setAsk(null);
      if (answer === "cancel") return "cancel";
      return answer === "yes" ? { after: record } : null;
    });

    // ---- a new booking (indent)
    setEventGuard(async (input) => {
      const category = keyCategoryForEvent(input);
      if (!category) return null;
      const { slots: index, state, vehicles: all } = live.current;
      const items = (input.vehicleIds ?? [])
        .map((id) => all.find((v) => v.id === id))
        .filter(Boolean)
        .map((v) => ({ mid: v.mid, type: v.type, remarks: v.remarks, slot: index.get(v.mid), key: state?.[v.mid]?.state ?? "in" }))
        .filter((x) => x.slot && x.key === "in");
      if (!items.length) return null;
      const what = input.tasking || input.title || category;
      const answer = await prompt({ kind: "indent", to: "out", items, category, title: what, start: input.start, end: input.end || input.start });
      setAsk(null);
      if (answer === "cancel") return "cancel";
      if (answer !== "yes") return null;
      return {
        after: async () => {
          for (const x of items) {
            await live.current.moveKey({
              mid: x.mid,
              to: "out",
              category,
              reason: `${input.kind === "tasking" ? input.field || "TASKING" : input.kind.toUpperCase()}: ${what}`,
              remarks: x.remarks || what,
              note: `Indent ${input.start}${input.end && input.end !== input.start ? ` to ${input.end}` : ""}`,
            });
          }
        },
      };
    });
    return () => {
      setSaveGuard(null);
      setEventGuard(null);
    };
  }, [setSaveGuard, setEventGuard]);

  if (!ask) return null;
  const out = ask.to === "out";
  const many = ask.items.length > 1;
  return (
    <Dialog open onClose={() => ask.resolve("cancel")} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <KeyOutlinedIcon />
        {ask.kind === "indent" ? `Indent: ${ask.title}` : `Key ${out ? "out" : "in"}: ${ask.items[0].mid}`}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          {ask.kind === "indent" ? (
            <>
              {many ? `${ask.items.length} vehicles are` : `${ask.items[0].mid} is`} being indented for <b>{ask.category}</b>
              {ask.start ? ` (${ask.start}${ask.end !== ask.start ? ` to ${ask.end}` : ""})` : ""}. Take {many ? "their keys" : "its key"} <b>OUT</b> of
              the key press from:
            </>
          ) : out ? (
            <>
              {ask.items[0].mid} is going out on <b>{ask.category}</b>. Has its key been taken <b>OUT</b> of the key press? Take it from:
            </>
          ) : (
            <>
              {ask.items[0].mid} is back. Is its key <b>IN</b> the key press? It goes back to:
            </>
          )}
        </Typography>
        <Box sx={{ display: "grid", gap: 1, maxHeight: 320, overflowY: "auto" }}>
          {ask.items.map((x) => (
            <Box
              key={x.mid}
              sx={{ p: 1.25, borderRadius: 2, border: 1, borderColor: "divider", display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}
            >
              <Box sx={{ px: 1.25, py: 0.75, borderRadius: 1.5, bgcolor: "secondary.main", color: "secondary.contrastText", textAlign: "center", minWidth: 96 }}>
                <Typography variant="caption" sx={{ display: "block", fontWeight: 700, lineHeight: 1.2 }}>
                  {pressName(x.slot)}
                </Typography>
                <Typography sx={{ fontWeight: 800, lineHeight: 1.2 }}>Slot {x.slot.slot}</Typography>
              </Box>
              <Box sx={{ flex: 1, minWidth: 140 }}>
                <Typography sx={{ fontWeight: 800 }}>{x.mid}</Typography>
                <Typography variant="body2" sx={{ opacity: 0.8 }}>
                  {x.type}
                  {x.slot.fuelTag ? " · fuel tag" : ""}
                </Typography>
              </Box>
              {out && ask.category && <Chip size="small" label={ask.category} color={CATEGORY_COLOR[ask.category]} />}
            </Box>
          ))}
        </Box>
        {out && ask.kind === "status" && ask.remarks && (
          <Typography variant="body2" sx={{ mt: 1.5, opacity: 0.85 }}>
            Remarks: {ask.remarks}
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1, px: 3, pb: 2 }}>
        <Button onClick={() => ask.resolve("cancel")} color="inherit">
          Cancel
        </Button>
        <Button onClick={() => ask.resolve("no")} color="warning" variant="outlined">
          {ask.kind === "indent" ? "Not yet - save the indent" : "Not yet - save anyway"}
        </Button>
        <Button onClick={() => ask.resolve("yes")} color="secondary" variant="contained" autoFocus>
          {ask.kind === "indent" ? `Yes, key${many ? "s" : ""} out` : `Yes, key ${out ? "out" : "in"}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
