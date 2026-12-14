import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Chip,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import LoginOutlinedIcon from "@mui/icons-material/LoginOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import OpenInNewOutlinedIcon from "@mui/icons-material/OpenInNewOutlined";
import Header from "../../components/Header";
import StatBox from "../../components/StatBox";
import PageTip from "../../components/PageTip";
import ConfirmDialog from "../../components/ConfirmDialog";
import { DataGrid } from "../../components/DataGrid";
import { DeployChip } from "../../components/Chips";
import { tokens, PANEL } from "../../theme";
import { useAuth } from "../../auth/AuthContext";
import { useVehicles } from "../../data/VehiclesContext";
import { formatDateTime } from "../../utils/vehicle";
import { gridSx } from "../../utils/gridSx";
import { KEY_CATEGORIES } from "../../../shared/keys.js";
import { keyRows } from "./keyData";
import { CategoryChip, KeyStateChip } from "./KeyChips";

const ACTION_LABEL = {
  "key-out": "Key out",
  "key-in": "Key in",
  "daily-check": "Daily check",
  "confirm-all": "Confirmed all",
  "slot-edit": "Slot edited",
  "switched-on": "Key Press switched on",
  "switched-off": "Key Press switched off",
};
const sameDay = (iso) =>
  iso && new Date(iso).toDateString() === new Date().toDateString();

export default function KeyPress() {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const {
    keys,
    vehicles,
    deployOf,
    events,
    today,
    loading,
    moveKey,
    confirmKeys,
    checkKeys,
    editKeySlot,
    setKeyPressEnabled,
  } = useVehicles();
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState("");
  const toggleFeature = async (on) => {
    setSwitching(true);
    setSwitchError("");
    try {
      await setKeyPressEnabled(on);
    } catch (err) {
      setSwitchError(err.message);
    } finally {
      setSwitching(false);
    }
  };
  const [tab, setTab] = useState("outstanding");
  const [press, setPress] = useState("ALL");
  const [category, setCategory] = useState("ALL");
  const [search, setSearch] = useState("");
  const [moving, setMoving] = useState(null); // row to key in
  const [keyingOut, setKeyingOut] = useState(null); // row to key out (purpose + remarks)
  const [checking, setChecking] = useState(false);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [editing, setEditing] = useState(null); // { press, slot, mid, type, keys, fuelTag }

  const all = useMemo(
    () =>
      keyRows({
        presses: keys.presses,
        state: keys.state,
        vehicles,
        deployOf,
        events,
        today,
      }),
    [keys.presses, keys.state, vehicles, deployOf, events, today],
  );
  const inPress = all.filter((r) => press === "ALL" || r.pressId === press);
  // search: MID, type, remarks, reason, key press or slot ("31 62", "camp_31", "headlight")
  const words = search.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const hay = (r) =>
    [
      r.mid,
      r.type,
      r.remarks,
      r.recordedRemarks,
      r.reason,
      r.recordedReason,
      r.press,
      r.press?.replace("KHATIB ", ""),
      `NO. ${r.slot}`,
      r.slot,
      r.by,
      r.category,
      r.recordedCategory,
      r.action,
      r.note,
    ]
      .filter((x) => x !== undefined && x !== null && x !== "")
      .join(" ")
      .toUpperCase();
  const matches = (r) => words.every((w) => hay(r).includes(w));
  const rows = inPress
    .filter(
      (r) =>
        category === "ALL" ||
        (r.recorded === "out" ? r.recordedCategory : r.category) === category,
    )
    .filter(matches);

  const totalSlots = keys.presses.reduce((n, p) => n + (p.size || 84), 0);
  const outRows = all.filter((r) => r.recorded === "out");
  const outstanding = all.filter((r) => r.outstanding);
  const checkedToday = sameDay(keys.check?.at);

  const pickTab = (t) => () => setTab((cur) => (cur === t ? cur : t));

  // ---------------------------------------------------------------- columns
  const base = [
    {
      field: "press",
      headerName: "Key press",
      width: 150,
      valueGetter: (v, r) => r.press.replace("KHATIB ", ""),
    },
    {
      field: "slot",
      headerName: "Slot",
      width: 70,
      type: "number",
      align: "left",
      headerAlign: "left",
    },
    { field: "mid", headerName: "MID", width: 90 },
    { field: "type", headerName: "Vehicle type", flex: 1, minWidth: 170 },
  ];
  const statusCol = {
    field: "status",
    headerName: "Manage Vehicles",
    width: 140,
    sortable: false,
    renderCell: ({ row }) =>
      row.vehicle ? (
        <DeployChip vehicle={row.vehicle} />
      ) : (
        <Typography variant="caption">not in fleet</Typography>
      ),
  };
  const bookBtn = (row) => {
    const to = row.outstanding
      ? row.expected
      : row.recorded === "out"
        ? "in"
        : "out";
    return (
      <Button
        size="small"
        variant={row.outstanding ? "contained" : "outlined"}
        color={to === "out" ? "warning" : "success"}
        startIcon={
          to === "out" ? <LogoutOutlinedIcon /> : <LoginOutlinedIcon />
        }
        onClick={() =>
          to === "out" ? setKeyingOut(row) : setMoving({ ...row, to })
        }
      >
        Key {to}
      </Button>
    );
  };
  const columns = {
    outstanding: [
      ...base,
      statusCol,
      {
        field: "should",
        headerName: "Key should be",
        width: 170,
        sortable: false,
        renderCell: ({ row }) => (
          <Box sx={{ display: "flex", gap: 0.5 }}>
            <KeyStateChip state={row.expected} />
            <CategoryChip category={row.category} />
          </Box>
        ),
      },
      {
        field: "recorded",
        headerName: "Key press says",
        width: 130,
        renderCell: ({ row }) => <KeyStateChip state={row.recorded} />,
      },
      {
        field: "remarks",
        headerName: "Remarks (Manage Vehicles)",
        flex: 1,
        minWidth: 180,
        valueGetter: (v, r) => r.remarks || r.reason,
      },
      {
        field: "act",
        headerName: "",
        width: 230,
        sortable: false,
        renderCell: ({ row }) => (
          <Box sx={{ display: "flex", gap: 0.5 }}>
            {bookBtn(row)}
            <Tooltip title="Check it in Manage Vehicles">
              <IconButton size="small" onClick={() => openVehicle(row.mid)}>
                <OpenInNewOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        ),
      },
    ],
    out: [
      ...base,
      {
        field: "recordedCategory",
        headerName: "Out for",
        width: 110,
        renderCell: ({ row }) => (
          <CategoryChip category={row.recordedCategory} />
        ),
      },
      {
        field: "recordedRemarks",
        headerName: "Remarks",
        flex: 1,
        minWidth: 180,
        valueGetter: (v, r) =>
          r.recordedRemarks || r.remarks || r.recordedReason,
      },
      { field: "recordedReason", headerName: "Reason", width: 170 },
      {
        field: "at",
        headerName: "Out since",
        width: 170,
        valueFormatter: (v) => (v ? formatDateTime(v) : ""),
      },
      { field: "by", headerName: "By", width: 120 },
      statusCol,
      {
        field: "act",
        headerName: "",
        width: 120,
        sortable: false,
        renderCell: ({ row }) => bookBtn(row),
      },
    ],
    slots: [
      ...base,
      {
        field: "fuelTag",
        headerName: "Fuel tag",
        width: 80,
        valueFormatter: (v) => (v ? "YES" : "NO"),
      },
      {
        field: "recorded",
        headerName: "Key",
        width: 100,
        renderCell: ({ row }) => <KeyStateChip state={row.recorded} />,
      },
      {
        field: "cat",
        headerName: "Out for",
        width: 110,
        sortable: false,
        renderCell: ({ row }) => (
          <CategoryChip
            category={row.recorded === "out" ? row.recordedCategory : null}
          />
        ),
      },
      {
        field: "remark",
        headerName: "Remarks",
        flex: 1,
        minWidth: 140,
        valueGetter: (v, r) =>
          r.recorded === "out"
            ? r.recordedRemarks || r.remarks || r.recordedReason
            : "",
      },
      statusCol,
      {
        field: "act",
        headerName: "",
        width: 130,
        sortable: false,
        renderCell: ({ row }) => (row.vehicle ? bookBtn(row) : null),
      },
      ...(isAdmin
        ? [
            {
              field: "edit",
              headerName: "",
              width: 60,
              sortable: false,
              renderCell: ({ row }) => (
                <IconButton
                  size="small"
                  aria-label={`Edit slot ${row.slot}`}
                  onClick={() =>
                    setEditing({
                      press: row.pressId,
                      slot: row.slot,
                      mid: row.mid,
                      type: row.type,
                      keys: row.keys,
                      fuelTag: row.fuelTag,
                    })
                  }
                >
                  <EditOutlinedIcon fontSize="small" />
                </IconButton>
              ),
            },
          ]
        : []),
    ],
    history: [
      {
        field: "at",
        headerName: "When",
        width: 170,
        valueFormatter: (v) => formatDateTime(v),
      },
      { field: "by", headerName: "By", width: 130 },
      {
        field: "action",
        headerName: "What",
        width: 130,
        valueFormatter: (v) => ACTION_LABEL[v] ?? v,
      },
      { field: "mid", headerName: "MID", width: 90 },
      {
        field: "where",
        headerName: "Key press / slot",
        width: 170,
        valueGetter: (v, r) =>
          r.press ? `${r.press.replace("KHATIB ", "")} · No. ${r.slot}` : "",
      },
      {
        field: "category",
        headerName: "Out for",
        width: 110,
        renderCell: ({ row }) => <CategoryChip category={row.category} />,
      },
      {
        field: "detail",
        headerName: "Remarks / note",
        flex: 1,
        minWidth: 220,
        valueGetter: (v, r) =>
          [
            r.remarks,
            r.reason,
            r.note,
            r.action === "daily-check"
              ? `${r.count} outstanding at the time`
              : "",
            r.action === "confirm-all" ? `${r.count} vehicle(s)` : "",
          ]
            .filter(Boolean)
            .join(" · "),
      },
    ],
  };
  const tableRows = {
    outstanding: rows.filter((r) => r.outstanding),
    out: rows.filter((r) => r.recorded === "out"),
    slots: rows,
    history: [...keys.history]
      .reverse()
      .filter(
        (h) =>
          press === "ALL" ||
          h.press === keys.presses.find((p) => p.id === press)?.name,
      )
      .filter((h) =>
        matches({ ...h, action: ACTION_LABEL[h.action] ?? h.action }),
      ),
  };

  // Manage Vehicles opens with that MID in the filter (its filters are remembered)
  const openVehicle = (mid) => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("argus.filters.vehicles") || "{}",
      );
      localStorage.setItem(
        "argus.filters.vehicles",
        JSON.stringify({
          ...saved,
          mid,
          availability: "ALL",
          type: "ALL",
          reason: "ALL",
          blocked: "ALL",
        }),
      );
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent("argus-filters-vehicles"));
    navigate("/");
  };

  if (!loading && keys.presses.length === 0) {
    return (
      <Box sx={{ m: { xs: "12px", sm: "20px" } }}>
        <Header
          title="KEY PRESS"
          subtitle="Key in / key out, checked against Manage Vehicles"
        />
        <Alert severity="info">This node has no key press set up yet.</Alert>
      </Box>
    );
  }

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
        <Header
          title="KEY PRESS"
          subtitle="KTN EKMS · key in / key out, checked against Manage Vehicles"
        />
        {isAdmin && (
          <Box
            sx={{
              ...PANEL,
              px: 2,
              py: 1,
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            <Chip
              size="small"
              label="BETA"
              color="warning"
              sx={{ fontWeight: 800 }}
            />
            <FormControlLabel
              sx={{ m: 0 }}
              control={
                <Switch
                  color="secondary"
                  checked={!!keys.enabled}
                  disabled={switching}
                  onChange={(e) => toggleFeature(e.target.checked)}
                />
              }
              label={
                <Typography sx={{ fontWeight: 700 }}>
                  {keys.enabled ? "Key Press on" : "Key Press off"}
                </Typography>
              }
            />
          </Box>
        )}
      </Box>
      {switchError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {switchError}
        </Alert>
      )}
      {!keys.enabled && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Key Press is switched <b>off</b> (beta). Commanders don&rsquo;t see
          this page, nothing asks about keys, and keys can&rsquo;t be keyed in
          or out. {isAdmin ? "Use the switch above to turn it on." : ""}
        </Alert>
      )}

      <Box sx={{ mb: 2 }}>
        <PageTip id="keypress">
          Every day: make sure <b>Outstanding</b> is 0. A vehicle on DUTY, ICT
          or WORKSHOP should have its key <b>out</b> (its Remarks are copied
          from Manage Vehicles); every other vehicle's key should be <b>in</b>{" "}
          the key press. Then press <b>Mark today&rsquo;s check done</b>.
        </PageTip>
      </Box>

      {/* TOTALS, in key slots: slots in = slots taken up - slots out */}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "16px", mb: "16px" }}>
        <StatBox
          label="Key slots taken"
          value={all.length}
          hint={`of ${totalSlots} slots · ${totalSlots - all.length} empty`}
          tone="total"
        />
        <StatBox
          label="Key in"
          value={all.length - outRows.length}
          hint="slots taken - key out"
          tone="available"
        />
        <StatBox
          label="Key out"
          value={outRows.length}
          hint="slots with the key out"
          tone="deployed"
          active={tab === "out"}
          onClick={pickTab("out")}
        />
        <StatBox
          label="Outstanding"
          value={outstanding.length}
          hint="key press ≠ Manage Vehicles"
          tone="unavailable"
          active={tab === "outstanding"}
          onClick={pickTab("outstanding")}
        />
      </Box>

      {/* THE 4 KEY PRESSES: slots in / slots taken, and a map of every slot */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "1fr 1fr",
            lg: `repeat(${Math.max(keys.presses.length, 1)}, 1fr)`,
          },
          gap: "12px",
          mb: "16px",
        }}
      >
        {keys.presses.map((p) => {
          const r = all.filter((x) => x.pressId === p.id);
          const out = r.filter((x) => x.recorded === "out");
          const bad = r.filter((x) => x.outstanding).length;
          const size = p.size || 84;
          const bySlot = new Map(r.map((x) => [x.slot, x]));
          const on = press === p.id;
          return (
            <Box
              key={p.id}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              onClick={() => setPress(on ? "ALL" : p.id)}
              onKeyDown={(e) =>
                (e.key === "Enter" || e.key === " ") &&
                setPress(on ? "ALL" : p.id)
              }
              sx={{
                ...PANEL,
                p: 1.75,
                cursor: "pointer",
                borderColor: on ? "secondary.main" : undefined,
                boxShadow: on
                  ? `0 0 0 2px ${theme.palette.secondary.main}`
                  : undefined,
              }}
            >
              <Box
                sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}
              >
                <KeyOutlinedIcon
                  fontSize="small"
                  sx={{ color: "secondary.main" }}
                />
                <Typography sx={{ fontWeight: 800 }}>
                  {p.name.replace("KHATIB ", "")}
                </Typography>
              </Box>
              <Typography
                variant="h3"
                sx={{ fontWeight: 800, lineHeight: 1.1 }}
              >
                {r.length - out.length}
                <Typography
                  component="span"
                  variant="h4"
                  sx={{ color: colors.grey[300], fontWeight: 600 }}
                >
                  {" "}
                  / {r.length}
                </Typography>
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.25 }}>
                slots with key in
              </Typography>
              <Typography variant="body2" sx={{ color: colors.grey[300] }}>
                {size} slots · {size - r.length} empty · {out.length} out
                {bad > 0 && (
                  <Box
                    component="span"
                    sx={{ color: "error.main", fontWeight: 700 }}
                  >
                    {" "}
                    · {bad} outstanding
                  </Box>
                )}
              </Typography>
              {/* slot map: 1 square per slot, in slot order (green in, amber out, red edge = outstanding) */}
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(12, 1fr)",
                  gap: "3px",
                  mt: 1.25,
                }}
              >
                {Array.from({ length: size }, (_, i) => {
                  const x = bySlot.get(i + 1);
                  const bg = !x
                    ? "transparent"
                    : x.recorded === "out"
                      ? theme.palette.warning.main
                      : theme.palette.success.main;
                  return (
                    <Box
                      key={i}
                      title={
                        x
                          ? `No. ${x.slot} · ${x.mid} ${x.type} · ${x.recorded === "out" ? `KEY OUT${x.recordedCategory ? ` (${x.recordedCategory})` : ""}` : "KEY IN"}${x.outstanding ? " · outstanding" : ""}`
                          : `No. ${i + 1} · empty`
                      }
                      onClick={(e) => {
                        if (!x) return;
                        e.stopPropagation();
                        setSearch(x.mid);
                        setTab("slots");
                      }}
                      sx={{
                        aspectRatio: "1",
                        borderRadius: "3px",
                        bgcolor: bg,
                        opacity: x ? 0.9 : 1,
                        border: x
                          ? x.outstanding
                            ? `2px solid ${theme.palette.error.main}`
                            : "none"
                          : `1px dashed ${colors.grey[600]}`,
                        boxShadow: x?.outstanding
                          ? `0 0 6px ${theme.palette.error.main}`
                          : "none",
                        cursor: x ? "pointer" : "default",
                        "&:hover": x
                          ? { opacity: 1, transform: "scale(1.25)" }
                          : {},
                        transition: "transform .1s",
                      }}
                    />
                  );
                })}
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* DUTY / ICT / WORKSHOP: keys out, by reason */}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "12px", mb: "16px" }}>
        {KEY_CATEGORIES.map((c) => {
          const r = outRows.filter(
            (x) =>
              x.recordedCategory === c &&
              (press === "ALL" || x.pressId === press),
          );
          const on = category === c;
          const tone = {
            DUTY: "deployed",
            DETAIL: "maintenance",
            ICT: "tasking",
            WORKSHOP: "unavailable",
          }[c];
          return (
            <StatBox
              key={c}
              label={c}
              value={r.length}
              hint="key slots out"
              tone={tone}
              active={on}
              onClick={() => setCategory(on ? "ALL" : c)}
            />
          );
        })}
      </Box>

      {/* DAILY CHECK */}
      <Box
        sx={{
          ...PANEL,
          p: 2,
          mb: 2,
          display: "flex",
          alignItems: "center",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        <FactCheckOutlinedIcon
          sx={{ color: checkedToday ? "success.main" : "warning.main" }}
        />
        <Box sx={{ flex: 1, minWidth: 220 }}>
          <Typography sx={{ fontWeight: 700 }}>
            {checkedToday
              ? `Today's check done by ${keys.check.by} at ${formatDateTime(keys.check.at)}`
              : "Today's check isn't done yet"}
          </Typography>
          <Typography variant="body2" sx={{ color: colors.grey[300] }}>
            {outstanding.length
              ? `${outstanding.length} vehicle(s) don't match Manage Vehicles - key them in / out or fix their status first.`
              : "Every key matches Manage Vehicles."}
          </Typography>
        </Box>
        {isAdmin && outstanding.length > 0 && (
          <Button
            variant="outlined"
            color="inherit"
            onClick={() => setConfirmingAll(true)}
          >
            Set all key slots from Manage Vehicles
          </Button>
        )}
        <Button
          variant="contained"
          color="secondary"
          startIcon={<FactCheckOutlinedIcon />}
          onClick={() => setChecking(true)}
        >
          Mark today&rsquo;s check done
        </Button>
      </Box>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          flexWrap: "wrap",
          mb: 1,
        }}
      >
        <TextField
          size="small"
          label="Search"
          placeholder="MID, type, remarks, CAMP_31, slot..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ flex: "1 1 320px", maxWidth: 520 }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
            },
          }}
        />
        {(search || press !== "ALL" || category !== "ALL") && (
          <Button
            size="small"
            color="inherit"
            onClick={() => {
              setSearch("");
              setPress("ALL");
              setCategory("ALL");
            }}
          >
            Clear filters
          </Button>
        )}
      </Box>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Tabs
          value={tab}
          onChange={(e, v) => setTab(v)}
          textColor="secondary"
          indicatorColor="secondary"
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab
            value="outstanding"
            label={`Outstanding (${tableRows.outstanding.length})`}
          />
          <Tab value="out" label={`Keys out (${tableRows.out.length})`} />
          <Tab value="slots" label={`All slots (${tableRows.slots.length})`} />
          <Tab value="history" label="History" />
        </Tabs>
        {isAdmin && tab === "slots" && (
          <Button
            size="small"
            startIcon={<EditOutlinedIcon />}
            onClick={() =>
              setEditing({
                press: keys.presses[0]?.id,
                slot: 1,
                mid: "",
                type: "",
                keys: 1,
                fuelTag: true,
                fresh: true,
              })
            }
          >
            Edit a slot
          </Button>
        )}
      </Box>

      <Box
        sx={{
          height: { xs: "70vh", md: "calc(100vh - 40px)" },
          mt: 1,
          ...gridSx(colors),
        }}
      >
        <DataGrid
          rows={tableRows[tab]}
          columns={columns[tab]}
          loading={loading}
          getRowId={(r) => r.id}
          density="compact"
          disableRowSelectionOnClick
          initialState={{ pagination: { paginationModel: { pageSize: 100 } } }}
          pageSizeOptions={[25, 50, 100]}
          localeText={{
            noRowsLabel:
              tab === "outstanding"
                ? "Nothing outstanding - every key matches Manage Vehicles."
                : "Nothing here.",
          }}
        />
      </Box>

      {/* book one key in / out */}
      <ConfirmDialog
        open={!!moving}
        title={moving ? `Key ${moving.to.toUpperCase()}: ${moving.mid}` : ""}
        confirmLabel={moving ? `Key ${moving.to}` : ""}
        confirmColor={moving?.to === "out" ? "warning" : "success"}
        message={
          moving
            ? `${moving.press} · Slot No. ${moving.slot} · ${moving.type}.` +
              (moving.to === "out"
                ? ` The key leaves the key press for ${moving.category ?? "-"}. Remarks copied from Manage Vehicles: "${moving.remarks || moving.reason || "-"}".`
                : " The key is back IN the key press.")
            : ""
        }
        onConfirm={() =>
          moveKey({
            mid: moving.mid,
            to: moving.to,
            category: moving.to === "out" ? moving.category : null,
            reason: moving.to === "out" ? moving.reason : "",
            remarks: moving.to === "out" ? moving.remarks || moving.reason : "",
          })
        }
        onClose={() => setMoving(null)}
      />

      <ConfirmDialog
        open={checking}
        title="Today's key check"
        confirmLabel="Check done"
        confirmColor="secondary"
        message={
          outstanding.length
            ? `${outstanding.length} vehicle(s) still don't match Manage Vehicles. They'll be recorded as outstanding in the history. Mark the check done anyway?`
            : `All ${all.length} key slots match Manage Vehicles (${all.length - outRows.length} in, ${outRows.length} out). Record today's check?`
        }
        onConfirm={() => checkKeys(outstanding.length)}
        onClose={() => setChecking(false)}
      />

      <ConfirmDialog
        open={confirmingAll}
        title="Set all key slots from Manage Vehicles?"
        confirmLabel={`Set ${outstanding.length} slot(s)`}
        confirmColor="secondary"
        message={`For first-time setup: the ${outstanding.length} outstanding vehicle(s) are recorded with their key where Manage Vehicles says it should be (out for DUTY / ICT / WORKSHOP, otherwise in). Only do this after checking the key press itself.`}
        onConfirm={() =>
          confirmKeys(
            outstanding.map((r) => ({
              mid: r.mid,
              to: r.expected,
              category: r.category,
              reason: r.reason,
            })),
            "Set from Manage Vehicles",
          )
        }
        onClose={() => setConfirmingAll(false)}
      />

      {keyingOut && (
        <KeyOutDialog
          row={keyingOut}
          onClose={() => setKeyingOut(null)}
          onSave={moveKey}
        />
      )}

      {editing && (
        <SlotDialog
          value={editing}
          presses={keys.presses}
          onClose={() => setEditing(null)}
          onSave={editKeySlot}
        />
      )}
    </Box>
  );
}

// Admin: change what's in one slot (or empty it)
function SlotDialog({ value, presses, onClose, onSave }) {
  const [v, setV] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  // picking another slot loads what's in it
  const load = (pressId, slot) => {
    const s = presses
      .find((p) => p.id === pressId)
      ?.slots.find((x) => x.slot === Number(slot));
    setV({
      ...v,
      press: pressId,
      slot,
      mid: s?.mid ?? "",
      type: s?.type ?? "",
      keys: s?.keys ?? 1,
      fuelTag: s?.fuelTag ?? true,
    });
  };
  const save = async (empty) => {
    setBusy(true);
    setError("");
    try {
      await onSave({
        ...v,
        slot: Number(v.slot),
        keys: Number(v.keys),
        mid: empty ? "" : v.mid.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Edit key press slot</DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
        <Box sx={{ display: "flex", gap: 1 }}>
          <TextField
            select
            size="small"
            label="Key press"
            value={v.press}
            onChange={(e) => load(e.target.value, v.slot)}
            sx={{ flex: 1 }}
          >
            {presses.map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            type="number"
            label="Slot No."
            value={v.slot}
            onChange={(e) => load(v.press, e.target.value)}
            sx={{ width: 110 }}
            inputProps={{ min: 1, max: 84 }}
          />
        </Box>
        <TextField
          size="small"
          label="Vehicle (MID)"
          value={v.mid}
          onChange={set("mid")}
        />
        <TextField
          size="small"
          label="Type of vehicle"
          value={v.type}
          onChange={set("type")}
        />
        <FormControlLabel
          control={
            <Switch
              checked={!!v.fuelTag}
              onChange={(e) => setV({ ...v, fuelTag: e.target.checked })}
            />
          }
          label="Fuel tag"
        />
        <Typography variant="caption" sx={{ opacity: 0.7 }}>
          Every change is recorded in the key press history.
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button color="error" onClick={() => save(true)} disabled={busy}>
          Empty slot
        </Button>
        <Box sx={{ flex: 1 }} />
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="secondary"
          onClick={() => save(false)}
          disabled={busy || !v.mid.trim()}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Key out by hand: where to take the key from, what for, and the remarks.
// An available vehicle goes out on DETAIL (never outstanding).
function KeyOutDialog({ row, onClose, onSave }) {
  const [category, setCategory] = useState(row.category || "DETAIL");
  const [remarks, setRemarks] = useState(row.remarks || row.reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave({
        mid: row.mid,
        to: "out",
        category,
        reason: category === "DETAIL" ? "DETAIL" : row.reason || category,
        remarks: remarks.trim(),
        note: category === "DETAIL" ? "Key out for a detail" : "",
      });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <KeyOutlinedIcon /> Key out: {row.mid}
      </DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
        <Box sx={{ display: "flex", gap: 1.5, alignItems: "center" }}>
          <Box
            sx={{
              px: 1.5,
              py: 1,
              borderRadius: 2,
              bgcolor: "secondary.main",
              color: "secondary.contrastText",
              textAlign: "center",
              minWidth: 110,
            }}
          >
            <Typography
              variant="caption"
              sx={{ display: "block", fontWeight: 700 }}
            >
              {row.press.replace("KHATIB ", "")}
            </Typography>
            <Typography variant="h5" sx={{ fontWeight: 800 }}>
              Slot {row.slot}
            </Typography>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 800 }}>
              Take the key from {row.press}, slot No. {row.slot}
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.8 }}>
              {row.type}
              {row.fuelTag ? " · fuel tag" : ""}
            </Typography>
          </Box>
        </Box>
        <TextField
          select
          size="small"
          label="Out for"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {KEY_CATEGORIES.map((c) => (
            <MenuItem key={c} value={c}>
              {c}
              {c === "DETAIL" ? " - driver / vehicle detail" : ""}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Remarks"
          placeholder="e.g. Detail: SM to HQ"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          helperText="Copied from Manage Vehicles - change it for this key out if you need to."
        />
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="warning"
          onClick={save}
          disabled={busy}
        >
          Key out
        </Button>
      </DialogActions>
    </Dialog>
  );
}
