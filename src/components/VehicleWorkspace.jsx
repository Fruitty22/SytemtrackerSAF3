import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  List,
  ListItemButton,
  MenuItem,
  TextField,
  Typography,
  alpha,
  keyframes,
  useTheme,
} from "@mui/material";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import Header from "./Header";
import { ShowMoreButtons, useShowMore } from "./ShowMore";
import useVehicleDialogs from "./useVehicleDialogs";
import { tokens, PANEL, BRAND } from "../theme";

// search glow: matches light up in teal; an exact MID match pulses
const matchPulse = (c) => keyframes`
  0%, 100% { box-shadow: 0 0 0 2px ${c}, 0 0 12px ${alpha(c, 0.55)}, 0 0 26px ${alpha(c, 0.25)}; }
  50%      { box-shadow: 0 0 0 2px ${c}, 0 0 20px ${alpha(c, 0.8)}, 0 0 42px ${alpha(c, 0.4)}; }
`;

// the MID with the searched digits marked: 20549 + "205" -> [205]49
const MidWithMatch = ({ mid, query, color }) => {
  const at = query ? mid.indexOf(query) : -1;
  if (at < 0) return mid;
  return (
    <>
      {mid.slice(0, at)}
      <Box
        component="mark"
        sx={{
          backgroundColor: alpha(color, 0.22),
          color,
          borderRadius: "4px",
          px: "2px",
          textShadow: `0 0 10px ${alpha(color, 0.9)}`,
          boxShadow: `inset 0 -2px 0 ${color}`,
        }}
      >
        {mid.slice(at, at + query.length)}
      </Box>
      {mid.slice(at + query.length)}
    </>
  );
};
import { useAuth } from "../auth/AuthContext";
import { useVehicles } from "../data/VehiclesContext";
import { byMid } from "../utils/vehicle";

// The layout shared by the three "Pages" screens, modelled on the Excel forms:
//   left  - Vehicle Type drop-down, Search MID box, and the list of MID numbers
//   right - the editor for the selected vehicle (each page passes its own)
//
// Props:
//   title, subtitle      page header
//   filters              [{ value, label, test(vehicle) }] - extra "Show" drop-down
//   renderBadge(v)       what to show next to each MID in the list
//   renderDetail(v)      the editor for the selected vehicle
//   summary              optional element shown above the two panels
//   renderBulk(list, clear)  optional: each vehicle gets a tick box; with any
//                        ticked, the right side shows this instead (change
//                        them all at once). clear() unticks them all.
const VehicleWorkspace = ({
  title,
  subtitle,
  filters,
  renderBadge,
  renderDetail,
  summary,
  alertOf,
  renderBulk,
}) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const { isAdmin } = useAuth();
  const { vehicles, loading, error } = useVehicles();

  const [type, setType] = useState("ALL");
  const [search, setSearch] = useState("");
  const [show, setShow] = useState(filters?.[0]?.value ?? "ALL");
  const [selectedId, setSelectedId] = useState(null);
  // ticked vehicles (only when the page offers renderBulk)
  const [ticked, setTicked] = useState(() => new Set());
  const tick = (id) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const clearTicked = () => setTicked(new Set());

  // opened from a vehicle's details (…?vehicle=<id>): select that vehicle
  const { search: urlQuery, pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const id = new URLSearchParams(urlQuery).get("vehicle");
    const v = id && vehicles.find((x) => x.id === id);
    if (!v) return;
    setSelectedId(v.id);
    setType("ALL");
    setShow(filters?.[0]?.value ?? "ALL");
    setSearch(v.mid);
    navigate(pathname, { replace: true }); // tidy the address bar
  }, [urlQuery, vehicles, pathname, navigate, filters]);

  const { openCreate, openEdit, openDelete, dialogs } = useVehicleDialogs({
    defaultType: type === "ALL" ? "" : type,
    onCreated: (v) => setSelectedId(v.id),
    onDeleted: () => setSelectedId(null),
  });

  const typeCounts = useMemo(() => {
    const counts = new Map();
    for (const v of vehicles) counts.set(v.type, (counts.get(v.type) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [vehicles]);

  const activeFilter = filters?.find((f) => f.value === show);
  const query = search.trim().toUpperCase();
  const glow = theme.palette.mode === "dark" ? BRAND.accentText : "#1c6f68"; // search-match glow colour
  const list = useMemo(
    () =>
      vehicles
        .filter(
          (v) =>
            (type === "ALL" || v.type === type) &&
            (!query || v.mid.includes(query)) &&
            (!activeFilter || activeFilter.test(v)),
        )
        .sort(byMid),
    [vehicles, type, query, activeFilter],
  );

  const selected = vehicles.find((v) => v.id === selectedId) ?? null;
  // ticked vehicles that still exist (one may have been deleted meanwhile)
  const tickedList = useMemo(
    () => vehicles.filter((v) => ticked.has(v.id)).sort(byMid),
    [vehicles, ticked],
  );
  const bulk = !!renderBulk && tickedList.length > 0;
  const allShownTicked = list.length > 0 && list.every((v) => ticked.has(v.id));
  const toggleAllShown = () =>
    setTicked((t) => {
      const next = new Set(t);
      if (allShownTicked) list.forEach((v) => next.delete(v.id));
      else list.forEach((v) => next.add(v.id));
      return next;
    });
  // only the first 50 are drawn (search / filter to find others, or "+50 more")
  const listState = useShowMore(list.length, 50);

  return (
    <Box sx={{ m: { xs: "12px", sm: "20px" } }}>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Header title={title} subtitle={subtitle} />
        <Button
          variant="contained"
          color="secondary"
          startIcon={<AddOutlinedIcon />}
          onClick={openCreate}
        >
          Add vehicle
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {summary}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            md: "minmax(280px, 380px) minmax(0, 1fr)",
          },
          gap: "20px",
          alignItems: "start",
        }}
      >
        {/* LEFT: pick a vehicle */}
        <Box sx={{ ...PANEL, p: 2 }}>
          <Box
            sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 1.5 }}
          >
            <TextField
              select
              size="small"
              label="Vehicle type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <MenuItem value="ALL">All types ({vehicles.length})</MenuItem>
              {typeCounts.map(([t, n]) => (
                <MenuItem key={t} value={t}>
                  {t} ({n})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              label="Search MID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {filters && (
              <TextField
                select
                size="small"
                label="Show"
                value={show}
                onChange={(e) => setShow(e.target.value)}
              >
                {filters.map((f) => (
                  <MenuItem key={f.value} value={f.value}>
                    {f.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Box>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              mb: 0.5,
              minHeight: 34,
            }}
          >
            {renderBulk && (
              <Checkbox
                size="small"
                checked={allShownTicked}
                indeterminate={
                  !allShownTicked && list.some((v) => ticked.has(v.id))
                }
                onChange={toggleAllShown}
                disabled={list.length === 0}
                slotProps={{
                  input: { "aria-label": `Tick all ${list.length} shown` },
                }}
                sx={{ p: 0.5, ml: 0.75 }}
              />
            )}
            <Typography variant="h6" sx={{ color: colors.grey[300], flex: 1 }}>
              MID number ({list.length})
            </Typography>
            {bulk && (
              <Button
                size="small"
                color="secondary"
                onClick={clearTicked}
                sx={{ whiteSpace: "nowrap" }}
              >
                {tickedList.length} ticked · Clear
              </Button>
            )}
          </Box>
          <List
            dense
            disablePadding
            sx={{
              maxHeight: { xs: 300, md: "52vh" },
              overflowY: "auto",
              backgroundColor: "background.default",
              borderRadius: "4px",
              // room for the glow around matches while searching
              ...(query
                ? { p: 1, display: "flex", flexDirection: "column", gap: 1 }
                : {}),
            }}
          >
            {list.slice(0, listState.limit).map((v) => {
              const exact = !!query && v.mid === query;
              const alert = !query && alertOf?.(v);
              const red = theme.palette.error.main;
              return (
                <ListItemButton
                  key={v.id}
                  selected={bulk ? ticked.has(v.id) : v.id === selectedId}
                  // while vehicles are ticked, a click ticks / unticks
                  onClick={() => (bulk ? tick(v.id) : setSelectedId(v.id))}
                  sx={{
                    display: "flex",
                    gap: 1,
                    alignItems: "center",
                    // needs attention (e.g. blank maintenance items): glows red
                    ...(alert
                      ? {
                          my: 0.5,
                          borderRadius: "10px",
                          backgroundColor: alpha(red, 0.1),
                          boxShadow: `inset 0 0 0 1px ${alpha(red, 0.75)}, 0 0 12px ${alpha(red, 0.35)}`,
                          "&:hover": { backgroundColor: alpha(red, 0.18) },
                        }
                      : {}),
                    // searching: every match glows teal, an exact MID match pulses
                    ...(query
                      ? {
                          borderRadius: "10px",
                          backgroundColor: alpha(glow, exact ? 0.2 : 0.1),
                          boxShadow: `0 0 0 1px ${alpha(glow, 0.7)}, 0 0 14px ${alpha(glow, 0.35)}`,
                          transition:
                            "box-shadow .2s ease, background-color .2s ease",
                          "&:hover": { backgroundColor: alpha(glow, 0.18) },
                          ...(exact
                            ? {
                                animation: `${matchPulse(glow)} 2.2s ease-in-out infinite`,
                                "@media (prefers-reduced-motion: reduce)": {
                                  animation: "none",
                                  boxShadow: `0 0 0 2px ${glow}, 0 0 18px ${alpha(glow, 0.6)}`,
                                },
                              }
                            : {}),
                        }
                      : {}),
                  }}
                >
                  {renderBulk && (
                    <Checkbox
                      size="small"
                      checked={ticked.has(v.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => tick(v.id)}
                      slotProps={{ input: { "aria-label": `Tick ${v.mid}` } }}
                      sx={{ p: 0.5, ml: -0.5 }}
                    />
                  )}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: 15 }}>
                      <MidWithMatch mid={v.mid} query={query} color={glow} />
                    </Typography>
                    {(type === "ALL" || isAdmin) && (
                      <Typography
                        variant="caption"
                        sx={{ color: colors.grey[300] }}
                        noWrap
                        component="div"
                      >
                        {type === "ALL" ? v.type : ""}
                        {type === "ALL" && isAdmin ? " · " : ""}
                        {isAdmin ? v.ownerName : ""}
                      </Typography>
                    )}
                  </Box>
                  {renderBadge?.(v)}
                </ListItemButton>
              );
            })}
            {(listState.hidden > 0 || listState.expanded) && (
              <Box
                sx={{
                  display: "flex",
                  gap: 1,
                  flexWrap: "wrap",
                  alignItems: "center",
                  p: 1.5,
                }}
              >
                <Typography variant="caption" sx={{ opacity: 0.7 }}>
                  Showing {listState.limit} of {list.length}
                </Typography>
                <ShowMoreButtons state={listState} />
              </Box>
            )}
            {list.length === 0 && (
              <Typography sx={{ p: 2, color: colors.grey[300] }}>
                {loading
                  ? "Loading..."
                  : vehicles.length === 0
                    ? "No vehicles yet. Add one, or import them on Manage Vehicles."
                    : "No vehicles match."}
              </Typography>
            )}
          </List>
        </Box>

        {/* RIGHT: edit the selected vehicle */}
        <Box sx={{ ...PANEL, p: { xs: 2, sm: 3 }, minHeight: 300 }}>
          {bulk ? (
            <>
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 2,
                  flexWrap: "wrap",
                  mb: 1.5,
                }}
              >
                <Box>
                  <Typography
                    variant="h2"
                    sx={{ fontWeight: "bold", color: colors.grey[100] }}
                  >
                    {tickedList.length} vehicle
                    {tickedList.length === 1 ? "" : "s"}
                  </Typography>
                  <Typography
                    variant="h5"
                    sx={{ color: colors.greenAccent[400] }}
                  >
                    ticked in the list - change them all at once
                  </Typography>
                </Box>
                <Button size="small" color="inherit" onClick={clearTicked}>
                  Untick all
                </Button>
              </Box>
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 0.75,
                  mb: 2,
                  maxHeight: 96,
                  overflowY: "auto",
                }}
              >
                {tickedList.map((v) => (
                  <Chip
                    key={v.id}
                    size="small"
                    label={v.mid}
                    onDelete={() => tick(v.id)}
                  />
                ))}
              </Box>
              {renderBulk(tickedList, clearTicked)}
            </>
          ) : selected ? (
            <>
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 2,
                  flexWrap: "wrap",
                  mb: 2,
                }}
              >
                <Box>
                  <Typography
                    variant="h2"
                    sx={{ fontWeight: "bold", color: colors.grey[100] }}
                  >
                    {selected.mid}
                  </Typography>
                  <Typography
                    variant="h5"
                    sx={{ color: colors.greenAccent[400] }}
                  >
                    {selected.type}
                    {isAdmin ? ` · ${selected.ownerName}` : ""}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", gap: 1 }}>
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<EditOutlinedIcon />}
                    onClick={() => openEdit(selected)}
                  >
                    Edit details
                  </Button>
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteOutlineOutlinedIcon />}
                    onClick={() => openDelete(selected)}
                  >
                    Delete
                  </Button>
                </Box>
              </Box>
              {/* key: the editor starts fresh for each vehicle */}
              <Box key={selected.id}>{renderDetail(selected)}</Box>
            </>
          ) : (
            <Box
              sx={{
                height: 260,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Typography
                sx={{ color: colors.grey[300], textAlign: "center", px: 2 }}
              >
                Select a vehicle from the list to see and change it.
                {renderBulk ? " Tick several to change them all at once." : ""}
              </Typography>
            </Box>
          )}
        </Box>
      </Box>

      {dialogs}
    </Box>
  );
};

export default VehicleWorkspace;
