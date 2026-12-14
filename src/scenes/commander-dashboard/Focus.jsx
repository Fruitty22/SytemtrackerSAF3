import { useMemo } from "react";
import {
  Alert,
  Box,
  ButtonBase,
  LinearProgress,
  Typography,
} from "@mui/material";
import { useNavigate } from "react-router";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CelebrationOutlinedIcon from "@mui/icons-material/CelebrationOutlined";
import { PANEL } from "../../theme";

const DAY = 86400000;

// "To do" (unfinished work pulls people back - Zeigarnik) and the few reasons
// behind most unavailable vehicles (Pareto), plus an "all ready" moment (Peak-End).
export default function Focus({ list, deployOf, user, isMine }) {
  const navigate = useNavigate();
  const todo = useMemo(() => {
    const now = Date.now();
    // blank = a COUNTED item with no Y / N yet. Items disregarded for the vehicle's
    // type (e.g. P-PLATE on a crane) don't need filling in, so they're left out.
    const blank = list.filter((v) =>
      deployOf(v).itemRows.some(
        (r) => r.counted && !String(r.value ?? "").trim(),
      ),
    ).length;
    const itemN = list.filter((v) =>
      deployOf(v).reasons.some((r) => r.kind === "maintenance"),
    ).length;
    const stale = list.filter(
      (v) => now - new Date(v.updatedAt || 0).getTime() > 14 * DAY,
    ).length;
    const rows = [];
    if (isMine && user.role === "commander" && !user.sheets?.length)
      rows.push({
        text: "Claim your worksheet",
        sub: "Account menu → My worksheet",
        to: "/",
      });
    if (itemN)
      rows.push({
        text: `${itemN} vehicle(s) have an item at N`,
        sub: "Fix it, or set Y once it's sorted",
        to: "/edit-maintenance",
      });
    if (stale)
      rows.push({
        text: `${stale} vehicle(s) not updated in 14+ days`,
        sub: "Check they're still right",
        to: "/",
      });
    if (blank)
      rows.push({
        text: `${blank} vehicle(s) have blank items`,
        sub: "Fill in Y or N",
        to: "/edit-maintenance",
      });
    const checked = list.filter(
      (v) => now - new Date(v.updatedAt || 0).getTime() <= 14 * DAY,
    ).length;
    return { rows, checked };
  }, [list, deployOf, user, isMine]);

  const pareto = useMemo(() => {
    const down = list.filter((v) => deployOf(v).status === "unavailable");
    const count = new Map();
    for (const v of down)
      for (const f of new Set(deployOf(v).reasons.map((r) => r.field)))
        count.set(f, (count.get(f) ?? 0) + 1);
    const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const top3 = new Set(top.slice(0, 3).map(([f]) => f));
    const covered = down.filter((v) =>
      deployOf(v).reasons.some((r) => top3.has(r.field)),
    ).length;
    return {
      down: down.length,
      top,
      share: down.length ? Math.round((covered / down.length) * 100) : 0,
    };
  }, [list, deployOf]);

  const total = list.length;
  const ready = list.filter((v) => deployOf(v).ava).length;
  const max = pareto.top[0]?.[1] ?? 1;

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", gap: "16px", mb: "20px" }}
    >
      {total > 0 && ready === total && (
        <Alert
          icon={<CelebrationOutlinedIcon />}
          severity="success"
          variant="filled"
          sx={{ fontSize: 16, fontWeight: 700 }}
        >
          All {total} vehicles ready. Nice work.
        </Alert>
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
          gap: "16px",
        }}
      >
        <Box sx={{ ...PANEL, p: 2 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            To do
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.75, mb: 1 }}>
            {todo.checked} of {total} checked in the last 14 days
          </Typography>
          <LinearProgress
            variant="determinate"
            value={total ? (todo.checked / total) * 100 : 0}
            color="secondary"
            sx={{ height: 8, borderRadius: 4, mb: 1.5 }}
          />
          {todo.rows.length === 0 ? (
            <Typography sx={{ opacity: 0.8 }}>Nothing left to do.</Typography>
          ) : (
            todo.rows.map((r) => (
              <ButtonBase
                key={r.text}
                onClick={() => navigate(r.to)}
                sx={{
                  width: "100%",
                  justifyContent: "space-between",
                  textAlign: "left",
                  p: 1.25,
                  mb: 0.75,
                  borderRadius: 2,
                  border: 1,
                  borderColor: "divider",
                  "&:hover": { borderColor: "secondary.main" },
                }}
              >
                <Box>
                  <Typography sx={{ fontWeight: 700 }}>{r.text}</Typography>
                  <Typography variant="caption" sx={{ opacity: 0.7 }}>
                    {r.sub}
                  </Typography>
                </Box>
                <ChevronRightIcon />
              </ButtonBase>
            ))
          )}
        </Box>
        <Box sx={{ ...PANEL, p: 2 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            What's holding vehicles back
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.75, mb: 1.5 }}>
            {pareto.down ? (
              <>
                Fixing the top 3 reasons would help <b>{pareto.share}%</b> of
                the {pareto.down} unavailable vehicles.
              </>
            ) : (
              "No unavailable vehicles."
            )}
          </Typography>
          {pareto.top.map(([f, n], i) => (
            <Box
              key={f}
              sx={{
                display: "grid",
                gridTemplateColumns: "150px 1fr 40px",
                alignItems: "center",
                gap: 1,
                mb: 0.9,
              }}
            >
              <Typography
                variant="body2"
                sx={{ fontWeight: i < 3 ? 700 : 400 }}
                noWrap
              >
                {f}
              </Typography>
              <Box
                sx={{ height: 14, borderRadius: 7, bgcolor: "action.hover" }}
              >
                <Box
                  sx={{
                    height: 14,
                    borderRadius: 7,
                    width: `${(n / max) * 100}%`,
                    bgcolor: i < 3 ? "error.main" : "grey.600",
                  }}
                />
              </Box>
              <Typography
                variant="body2"
                sx={{ textAlign: "right", fontWeight: 700 }}
              >
                {n}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
