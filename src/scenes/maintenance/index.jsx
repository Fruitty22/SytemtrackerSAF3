import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListSubheader,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import VehicleWorkspace from "../../components/VehicleWorkspace";
import ConfirmDialog from "../../components/ConfirmDialog";
import { DeployChip, IssuesChip, LevelChip } from "../../components/Chips";
import PageTip from "../../components/PageTip";
import { tokens } from "../../theme";
import { useVehicles } from "../../data/VehiclesContext";
import { formatDateTime, issueCount, recordCount } from "../../utils/vehicle";
import {
  MAINTENANCE_FIELDS,
  MAINTENANCE_LEVELS,
} from "../../../shared/config.js";

// The items in four groups, so the list is scanned as four short sections.
// Any item not named here (e.g. added later in Manage Criteria) goes under "Other".
const GROUPS = [
  ["Documents", ["AVI SLIP", "VC STICKER", "MLC", "P-PLATE", "KEY/FUEL TAG"]],
  ["Body", ["CANOPY", "CUSHION COVER", "SEATS CONDITION", "CLEANINESS"]],
  ["Safety", ["SAFETY BELTS / STRAP", "FE", "WHEEL-CHOKE", "TYRES"]],
  ["Equipment", ["BII TOOL", "AIRCON", "IVC", "IVC 2"]],
];
const named = new Set(GROUPS.flatMap(([, items]) => items));
const MAINTENANCE_GROUPS = [
  ...GROUPS.map(([name, items]) => ({
    name,
    items: items.filter((f) => MAINTENANCE_FIELDS.includes(f)),
  })),
  { name: "Other", items: MAINTENANCE_FIELDS.filter((f) => !named.has(f)) },
].filter((g) => g.items.length);
import { disregardsFor } from "../../../shared/deployability.js";

// Pick fields (like "Select Fields" in Excel), give them a level, apply.
// Each field's record can also be cleared on its own.
const MaintenanceEditor = ({ vehicle }) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const { updateVehicle, disregards } = useVehicles();
  const ignored = new Set(disregardsFor(disregards, vehicle.type));
  const records = vehicle.maintenance ?? {};

  const [selected, setSelected] = useState([]);
  const [level, setLevel] = useState(MAINTENANCE_LEVELS[0].value);
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const toggle = (field) => {
    const next = selected.includes(field)
      ? selected.filter((f) => f !== field)
      : [...selected, field];
    setSelected(next);
    // picking a single field that already has a record loads it for editing
    if (next.length === 1 && records[next[0]]) {
      setLevel(records[next[0]].level);
      setRemark(records[next[0]].remark ?? "");
    }
  };

  const save = async (maintenance, doneText) => {
    setBusy(true);
    setMessage(null);
    try {
      await updateVehicle(vehicle.id, { maintenance });
      setMessage({ severity: "success", text: doneText });
      return true;
    } catch (err) {
      setMessage({ severity: "error", text: err.message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    const changes = Object.fromEntries(
      selected.map((f) => [f, { level, remark }]),
    );
    const ok = await save(
      changes,
      `${selected.length} field(s) set to ${level}.`,
    );
    if (ok) {
      setSelected([]);
      setRemark("");
    }
  };

  const clearOne = (field) =>
    save({ [field]: null }, `${field} record cleared.`);

  const clearAll = async () => {
    const changes = Object.fromEntries(
      Object.keys(records).map((f) => [f, null]),
    );
    if (!(await save(changes, "All maintenance records cleared."))) {
      throw new Error("Couldn't clear the records.");
    }
  };

  const allSelected = selected.length === MAINTENANCE_FIELDS.length;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Typography>
        {recordCount(vehicle)} of {MAINTENANCE_FIELDS.length} items filled in
        {issueCount(vehicle) > 0 && ` · ${issueCount(vehicle)} marked N`}
        {ignored.size > 0 &&
          " · items marked “ignored” don't count for this vehicle type"}
      </Typography>

      <PageTip id="maintenance">
        Tick the items, pick <b>Y</b> or <b>N</b> in the bar at the bottom, then
        press <b>Apply</b>.
      </PageTip>

      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Typography variant="h5" sx={{ fontWeight: 700 }}>
          Select fields
        </Typography>
        <Box>
          <Button
            size="small"
            color="inherit"
            onClick={() =>
              setSelected(allSelected ? [] : [...MAINTENANCE_FIELDS])
            }
          >
            {allSelected ? "Unselect all" : "Select all"}
          </Button>
          <Button
            size="small"
            color="error"
            disabled={busy || recordCount(vehicle) === 0}
            onClick={() => setConfirmClearAll(true)}
          >
            Clear all records
          </Button>
        </Box>
      </Box>

      {/* FIELD LIST */}
      <List
        dense
        disablePadding
        sx={{ backgroundColor: "background.default", borderRadius: "4px" }}
      >
        {MAINTENANCE_GROUPS.map((group) => [
          <ListSubheader
            key={`h-${group.name}`}
            disableSticky
            sx={{
              bgcolor: "transparent",
              lineHeight: "32px",
              pt: 1,
              fontWeight: 800,
              letterSpacing: "0.08em",
              fontSize: 12,
              color: "secondary.main",
            }}
          >
            {group.name.toUpperCase()}
            <Box
              component="span"
              sx={{ ml: 1, opacity: 0.6, fontWeight: 500, letterSpacing: 0 }}
            >
              {group.items.filter((f) => records[f]?.level === "N").length
                ? `${group.items.filter((f) => records[f]?.level === "N").length} at N`
                : ""}
            </Box>
          </ListSubheader>,
          ...group.items.map((field) => {
            const record = records[field];
            return (
              <ListItem
                key={field}
                disablePadding
                secondaryAction={
                  record && (
                    <Tooltip title={`Clear ${field} record`}>
                      <IconButton
                        edge="end"
                        disabled={busy}
                        onClick={() => clearOne(field)}
                        sx={{
                          ml: 2,
                          width: 40,
                          height: 40,
                          border: 1,
                          borderColor: "divider",
                          color: "error.main",
                        }}
                      >
                        <DeleteOutlineOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )
                }
              >
                <ListItemButton
                  onClick={() => toggle(field)}
                  sx={{
                    gap: 1.5,
                    pr: 9,
                    minHeight: 48,
                    // a counted item that's still blank glows red (disregarded items don't need filling in)
                    ...(!record && !ignored.has(field)
                      ? {
                          bgcolor: "rgba(244,67,54,.08)",
                          boxShadow:
                            "inset 3px 0 0 #F44336, 0 0 10px rgba(244,67,54,.18)",
                        }
                      : {}),
                  }}
                >
                  <Checkbox
                    edge="start"
                    size="small"
                    checked={selected.includes(field)}
                    tabIndex={-1}
                    sx={{ p: 0.5 }}
                  />
                  <Box sx={{ minWidth: 170 }}>
                    <Typography sx={{ fontWeight: 700 }}>{field}</Typography>
                    {ignored.has(field) && (
                      <Typography
                        variant="caption"
                        sx={{ color: "warning.main" }}
                      >
                        ignored for {vehicle.type}
                      </Typography>
                    )}
                  </Box>
                  <Box sx={{ minWidth: 90 }}>
                    {record ? (
                      <LevelChip level={record.level} />
                    ) : ignored.has(field) ? (
                      <Typography variant="body2" sx={{ opacity: 0.5 }}>
                        blank
                      </Typography>
                    ) : (
                      <Typography
                        variant="body2"
                        sx={{ color: "error.main", fontWeight: 700 }}
                      >
                        blank - needs Y / N
                      </Typography>
                    )}
                  </Box>
                  {record && (
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      {record.remark && (
                        <Typography variant="body2" noWrap>
                          {record.remark}
                        </Typography>
                      )}
                      <Typography
                        variant="caption"
                        sx={{ opacity: 0.6 }}
                        noWrap
                        component="div"
                      >
                        {formatDateTime(record.updatedAt)} · {record.updatedBy}
                      </Typography>
                    </Box>
                  )}
                </ListItemButton>
              </ListItem>
            );
          }),
        ])}
      </List>

      {/* APPLY BAR */}
      <Box
        sx={{
          display: "flex",
          gap: 2,
          flexWrap: "wrap",
          alignItems: "center",
          p: 2,
          borderRadius: "10px",
          // stays at the bottom of the screen, right under the items you tick
          position: "sticky",
          bottom: { xs: 76, md: 12 },
          zIndex: 3,
          bgcolor: "background.paper",
          border: 1,
          borderColor: selected.length ? "secondary.main" : "divider",
          boxShadow: "0 -6px 24px rgba(0,0,0,.35)",
          backdropFilter: "blur(14px)",
        }}
      >
        {message && (
          <Box sx={{ flexBasis: "100%" }}>
            {message.severity === "success" ? (
              <Alert
                severity="success"
                variant="filled"
                onClose={() => setMessage(null)}
                sx={{
                  alignItems: "center",
                  fontWeight: 600,
                  animation: "argusDone 1.6s ease-out",
                  "@keyframes argusDone": {
                    from: { boxShadow: "0 0 0 0 rgba(76,175,80,.7)" },
                    to: { boxShadow: "0 0 0 14px rgba(76,175,80,0)" },
                  },
                }}
              >
                {message.text} {vehicle.mid} is now{" "}
                <DeployChip vehicle={vehicle} />
              </Alert>
            ) : (
              <Alert severity={message.severity}>{message.text}</Alert>
            )}
          </Box>
        )}
        <TextField
          select
          size="small"
          label="Level"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          sx={{ minWidth: 140 }}
        >
          {MAINTENANCE_LEVELS.map((l) => (
            <MenuItem key={l.value} value={l.value}>
              {l.value}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Remark (optional)"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          sx={{ flex: "1 1 200px" }}
        />
        <Typography sx={{ fontWeight: 700, minWidth: 90 }}>
          {selected.length ? `${selected.length} selected` : "Tick items above"}
        </Typography>
        <Button
          variant="contained"
          color="secondary"
          size="large"
          disabled={busy || selected.length === 0}
          onClick={apply}
          sx={{ minHeight: 44 }}
        >
          Apply to {selected.length || ""} selected
        </Button>
      </Box>

      <ConfirmDialog
        open={confirmClearAll}
        title={`Clear all maintenance records for ${vehicle.mid}?`}
        message="Every item goes back to blank."
        confirmLabel="Clear all"
        onConfirm={clearAll}
        onClose={() => setConfirmClearAll(false)}
      />
    </Box>
  );
};

const filters = [
  { value: "ALL", label: "All vehicles", test: () => true },
  { value: "ISSUES", label: "With items N", test: (v) => issueCount(v) > 0 },
  {
    value: "OK",
    label: "No items N",
    test: (v) => recordCount(v) > 0 && issueCount(v) === 0,
  },
  {
    value: "NONE",
    label: "Nothing filled in yet",
    test: (v) => recordCount(v) === 0,
  },
];

// counted items still blank (items disregarded for the vehicle's type don't count)
const blankItems = (result) =>
  result.itemRows.filter((r) => r.counted && !String(r.value ?? "").trim())
    .length;

const Maintenance = () => {
  const { deployOf } = useVehicles();
  const blanks = (v) => blankItems(deployOf(v));
  const withBlank = [
    filters[0],
    { value: "BLANK", label: "With blank items", test: (v) => blanks(v) > 0 },
    ...filters.slice(1),
  ];
  return (
    <VehicleWorkspace
      title="EDIT MAINTENANCE LEVEL"
      subtitle="Y / N for each item. Only N (on a counted item) makes a vehicle NOT AVA"
      filters={withBlank}
      alertOf={(v) => blanks(v) > 0}
      renderBadge={(v) => (
        <Box sx={{ display: "flex", gap: 0.5, alignItems: "center" }}>
          {blanks(v) > 0 && (
            <Chip
              size="small"
              color="error"
              label={`${blanks(v)} blank`}
              sx={{ fontWeight: 700 }}
            />
          )}
          <IssuesChip vehicle={v} />
        </Box>
      )}
      renderDetail={(v) => <MaintenanceEditor vehicle={v} />}
    />
  );
};

export default Maintenance;
