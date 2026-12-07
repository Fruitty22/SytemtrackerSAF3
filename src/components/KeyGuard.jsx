import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import { useVehicles } from "../data/VehiclesContext";
import { keyCategory } from "../../shared/keys.js";
import { applyPatch, slotIndex } from "../scenes/keys/keyData";
import { CATEGORY_COLOR } from "../scenes/keys/KeyChips";

// Before a vehicle change is saved: if it moves the vehicle in or out of
// DUTY / ICT / WORKSHOP, ask whether its key has been booked out / in of the
// key press. Yes -> save + record the key; Not yet -> save, the key shows as
// outstanding; Cancel -> nothing is saved.
export default function KeyGuard() {
  const { keys, setSaveGuard, deployPreview, moveKey } = useVehicles();
  const [ask, setAsk] = useState(null); // { mid, slot, to, category, reason, resolve }
  const slots = useMemo(() => slotIndex(keys.presses), [keys.presses]);
  const live = useRef({});
  live.current = { slots, state: keys.state, deployPreview };

  const moveRef = useRef(moveKey);
  moveRef.current = moveKey;

  useEffect(() => {
    setSaveGuard(async (before, patch) => {
      if (!patch?.blocks && !patch?.ignoredBlocks) return null;
      const { slots: index, state, deployPreview: preview } = live.current;
      const slot = index.get(before.mid);
      if (!slot) return null;
      const next = keyCategory(preview(applyPatch(before, patch)));
      const to = next.category ? "out" : "in";
      const rec = state?.[before.mid];
      // the key press already shows the key where it should be: nothing to ask
      if ((rec?.state ?? "in") === to && (to === "in" || rec?.category === next.category)) return null;
      const answer = await new Promise((resolve) =>
        setAsk({ mid: before.mid, type: before.type, slot, to, category: next.category, reason: next.reason, remarks: patch.remarks ?? before.remarks ?? "", resolve })
      );
      setAsk(null);
      if (answer === "cancel") return "cancel";
      if (answer === "yes")
        return {
          after: (saved) =>
            moveRef.current({ mid: before.mid, to, category: next.category, reason: next.reason, remarks: to === "out" ? saved?.remarks || next.reason : "", note: "Recorded when the status changed" }),
        };
      return null; // saved; the key shows as outstanding until it's booked
    });
    return () => setSaveGuard(null);
  }, [setSaveGuard]);

  if (!ask) return null;
  const out = ask.to === "out";
  return (
    <Dialog open onClose={() => ask.resolve("cancel")} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <KeyOutlinedIcon /> Key {out ? "out" : "in"}: {ask.mid}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          {out ? (
            <>
              {ask.mid} is going out on <b>{ask.category}</b>. Has its key been taken <b>OUT</b> of the key press?
            </>
          ) : (
            <>
              {ask.mid} is back. Is its key <b>IN</b> the key press?
            </>
          )}
        </Typography>
        <Box sx={{ p: 1.5, borderRadius: 2, border: 1, borderColor: "divider", display: "grid", gap: 0.5 }}>
          <Typography variant="body2">
            <b>{ask.slot.press}</b> · Slot No. {ask.slot.slot}
          </Typography>
          <Typography variant="body2">
            {ask.type} · {ask.slot.keys} key{ask.slot.keys > 1 ? "s" : ""}
            {ask.slot.fuelTag ? " · fuel tag" : ""}
          </Typography>
          {out && (
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", mt: 0.5, flexWrap: "wrap" }}>
              <Chip size="small" label={ask.category} color={CATEGORY_COLOR[ask.category]} />
              <Typography variant="body2" sx={{ opacity: 0.85 }}>
                Remarks: {ask.remarks || ask.reason}
              </Typography>
            </Box>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1, px: 3, pb: 2 }}>
        <Button onClick={() => ask.resolve("cancel")} color="inherit">
          Cancel
        </Button>
        <Button onClick={() => ask.resolve("no")} color="warning" variant="outlined">
          Not yet - save anyway
        </Button>
        <Button onClick={() => ask.resolve("yes")} color="secondary" variant="contained" autoFocus>
          Yes, key {out ? "out" : "in"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
