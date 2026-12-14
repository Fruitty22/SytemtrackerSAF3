import { useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  MenuItem,
  TextField,
  Switch,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import VehicleWorkspace from "../../components/VehicleWorkspace";
import ConfirmDialog from "../../components/ConfirmDialog";
import { BlockedChip } from "../../components/Chips";
import { tokens } from "../../theme";
import { useVehicles } from "../../data/VehiclesContext";
import { formatDateTime } from "../../utils/vehicle";
import { BLOCK_FIELDS } from "../../../shared/config.js";
import {
  blockDatesText,
  blocksVehicle,
  blockWindow,
  disregardsFor,
  hasBlockRecord,
} from "../../../shared/deployability.js";
import { isoDate } from "../../../shared/schedule.js";

const isDated = (name) => !!BLOCK_FIELDS.find((f) => f.name === name)?.dated;

// Tick fields (TASKING, OVERSEAS, VOR STATUS...), pick a value, apply.
// Clear a field to unblock it.
const BlockEditor = ({ vehicle }) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const { vehicles, updateVehicle, disregards } = useVehicles();
  const records = vehicle.blocks ?? {};
  const ignored = new Set(disregardsFor(disregards, vehicle.type));

  const [selected, setSelected] = useState([]);
  // the value is typed (with suggestions), never kept as a saved option
  const [value, setValue] = useState("");
  // From / Until, only for a dated field (ICT)
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // suggestions: the fixed options in config.js + values IN FORCE today on
  // other vehicles. Nothing is saved as an option: a one-off value such as
  // "XTW'26 VEH" stops being suggested by itself once no vehicle has it on.
  const suggestions = useMemo(() => {
    const today = isoDate();
    const fields = selected.length ? selected : BLOCK_FIELDS.map((f) => f.name);
    const values = new Set();
    for (const name of fields) {
      for (const option of BLOCK_FIELDS.find((f) => f.name === name)?.options ??
        [])
        values.add(option);
      for (const v of vehicles) {
        const record = v.blocks?.[name];
        if (record?.value && blockWindow(record, today) === "on")
          values.add(record.value);
      }
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [selected, vehicles]);

  const dated = selected.some(isDated);
  const dateError =
    dated && from && until && until < from ? "Until can't be before From." : "";

  const toggle = (field) => {
    const next = selected.includes(field)
      ? selected.filter((f) => f !== field)
      : [...selected, field];
    setSelected(next);
    // picking one field that has a value loads it (and its dates) for editing
    if (next.length === 1 && records[next[0]]) {
      const record = records[next[0]];
      setValue(record.value);
      setFrom(record.from || "");
      setUntil(record.until || "");
    }
    // ticking a dated field (ICT) starts From at today
    if (!selected.includes(field) && isDated(field) && !records[field] && !from)
      setFrom(isoDate());
  };

  const save = async (blocks, doneText) => {
    setBusy(true);
    setMessage(null);
    try {
      await updateVehicle(vehicle.id, { blocks });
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
    const v = value.trim().toUpperCase();
    const changes = Object.fromEntries(
      selected.map((f) => [
        f,
        isDated(f) ? { value: v, from, until } : { value: v },
      ]),
    );
    const when = dated ? blockDatesText({ from, until }) : "";
    const done = `${selected.join(", ")} set to "${v}"${when ? ` (${dated && selected.length > 1 ? "ICT " : ""}${when})` : ""}.`;
    if (await save(changes, done)) {
      setSelected([]);
      setValue("");
      setFrom("");
      setUntil("");
    }
  };

  const clearOne = (field) => save({ [field]: null }, `${field} cleared.`);

  // count / ignore one blocked field for THIS vehicle only (other vehicles of
  // the same type are not affected)
  const ignoredHere = vehicle.ignoredBlocks ?? [];
  const toggleIgnoreHere = async (field) => {
    const next = ignoredHere.includes(field)
      ? ignoredHere.filter((f) => f !== field)
      : [...ignoredHere, field];
    setBusy(true);
    setMessage(null);
    try {
      await updateVehicle(vehicle.id, { ignoredBlocks: next });
      setMessage({
        severity: "success",
        text: `${field} is now ${next.includes(field) ? "ignored" : "counted"} for ${vehicle.mid} only.`,
      });
    } catch (err) {
      setMessage({ severity: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const clearAll = async () => {
    const changes = Object.fromEntries(
      Object.keys(records).map((f) => [f, null]),
    );
    if (!(await save(changes, "All blocked fields cleared.")))
      throw new Error("Couldn't clear them.");
  };

  // VOR STATUS only blocks with X: warn if another value is chosen for it
  const vorNote = selected
    .map((name) => BLOCK_FIELDS.find((f) => f.name === name))
    .filter((f) => f?.blockValues && value.trim() && !blocksVehicle(f, value))
    .map((f) => `${f.name} only blocks with ${f.blockValues.join(" / ")}`);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Typography>
        {Object.keys(records).length
          ? "Fields with a value take the vehicle out (NOT AVA). The switch on each row counts or ignores that field for this vehicle only."
          : "No blocked fields set. Tick a field below and choose a value to block this vehicle."}
      </Typography>

      {/* APPLY BAR */}
      <Box
        sx={{
          display: "flex",
          gap: 2,
          flexWrap: "wrap",
          alignItems: "center",
          p: 2,
          borderRadius: "4px",
          backgroundColor: "background.default",
        }}
      >
        <Autocomplete
          freeSolo
          size="small"
          options={suggestions}
          inputValue={value}
          onInputChange={(e, next) => setValue((next ?? "").toUpperCase())}
          sx={{ flex: "1 1 220px", maxWidth: 340 }}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Value"
              placeholder={
                dated ? "e.g. XTW VEH" : "Type or pick, e.g. EX WALLABY"
              }
            />
          )}
        />
        {dated && (
          <>
            <TextField
              size="small"
              type="date"
              label="ICT from"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ width: 170 }}
            />
            <TextField
              size="small"
              type="date"
              label="ICT until"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              error={!!dateError}
              helperText={dateError || (until ? "" : "Blank = until cleared")}
              slotProps={{
                inputLabel: { shrink: true },
                formHelperText: { sx: { m: 0, mt: 0.25 } },
              }}
              sx={{ width: 170 }}
            />
          </>
        )}
        <Button
          variant="contained"
          color="error"
          disabled={
            busy || selected.length === 0 || !value.trim() || !!dateError
          }
          onClick={apply}
        >
          Apply to {selected.length || ""} selected
        </Button>
      </Box>
      {vorNote.length > 0 && (
        <Alert severity="info">{vorNote.join(". ")}.</Alert>
      )}
      {dated && (
        <Typography variant="body2" sx={{ color: "text.secondary", mt: -1 }}>
          ICT only counts from the first date to the last date. After that it
          stops blocking by itself on every page; you can clear it whenever you
          like.
        </Typography>
      )}
      {message && <Alert severity={message.severity}>{message.text}</Alert>}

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
        <Button
          size="small"
          color="error"
          disabled={busy || Object.keys(records).length === 0}
          onClick={() => setConfirmClearAll(true)}
        >
          Clear all (unblock)
        </Button>
      </Box>

      <List
        dense
        disablePadding
        sx={{ backgroundColor: "background.default", borderRadius: "4px" }}
      >
        {BLOCK_FIELDS.map((field) => {
          const record = records[field.name];
          const typeIgnored = ignored.has(field.name);
          const vehicleIgnored = ignoredHere.includes(field.name);
          const counted = !typeIgnored && !vehicleIgnored;
          const phase = record ? blockWindow(record) : "on";
          const blocking =
            counted && phase === "on" && blocksVehicle(field, record?.value);
          const when = record ? blockDatesText(record) : "";
          return (
            <ListItem
              key={field.name}
              disablePadding
              // phone: a row with a value uses two lines - the switch stays on the first line
              sx={{
                "&& .MuiListItemSecondaryAction-root": {
                  top: { xs: record ? "8px" : "50%", sm: "50%" },
                  transform: {
                    xs: record ? "none" : "translateY(-50%)",
                    sm: "translateY(-50%)",
                  },
                },
              }}
              secondaryAction={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  <Tooltip
                    title={
                      typeIgnored
                        ? `Ignored for every ${vehicle.type} (Manage Disregards)`
                        : `Count ${field.name} for ${vehicle.mid} only`
                    }
                  >
                    <span>
                      <Switch
                        size="small"
                        checked={!vehicleIgnored}
                        disabled={busy}
                        onChange={() => toggleIgnoreHere(field.name)}
                        slotProps={{
                          input: {
                            "aria-label": `Count ${field.name} for this vehicle`,
                          },
                        }}
                      />
                    </span>
                  </Tooltip>
                  <Typography
                    variant="caption"
                    // phone: hidden - the field name already says "ignored for ..."
                    sx={{
                      display: { xs: "none", sm: "block" },
                      width: 58,
                      color: counted ? "text.secondary" : "warning.main",
                    }}
                  >
                    {counted ? "counted" : "ignored"}
                  </Typography>
                  <Tooltip title={record ? `Clear ${field.name}` : ""}>
                    <span>
                      <IconButton
                        edge="end"
                        size="small"
                        disabled={busy || !record}
                        onClick={() => clearOne(field.name)}
                        sx={{ visibility: record ? "visible" : "hidden" }}
                      >
                        <DeleteOutlineOutlinedIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
              }
            >
              <ListItemButton
                onClick={() => toggle(field.name)}
                // phone: a grid, so a value on the second line sits in the same column as "blank"
                sx={{
                  display: { xs: "grid", sm: "flex" },
                  gridTemplateColumns: "auto 96px minmax(0, 1fr)",
                  alignItems: "center",
                  columnGap: { xs: 1, sm: 1.5 },
                  rowGap: { xs: 0.25, sm: 1.5 },
                  pr: { xs: record ? 1 : "96px", sm: 20 },
                  pl: { xs: 1, sm: 2 },
                }}
              >
                <Checkbox
                  edge="start"
                  size="small"
                  checked={selected.includes(field.name)}
                  tabIndex={-1}
                  sx={{ p: 0.5 }}
                />
                <Box
                  sx={{
                    width: { xs: 96, sm: "auto" },
                    minWidth: { xs: 96, sm: 150 },
                    flexShrink: 0,
                  }}
                >
                  <Typography sx={{ fontWeight: 700 }}>{field.name}</Typography>
                  {vehicleIgnored && (
                    <Typography
                      variant="caption"
                      sx={{ color: "warning.main", display: "block" }}
                    >
                      ignored for this vehicle
                    </Typography>
                  )}
                  {typeIgnored && (
                    <Typography
                      variant="caption"
                      sx={{ color: "warning.main", display: "block" }}
                    >
                      ignored for every {vehicle.type}
                    </Typography>
                  )}
                </Box>
                <Box
                  sx={{
                    minWidth: { xs: 0, sm: 120 },
                    flex: { sm: 1, md: "0 0 auto" },
                    gridColumn: 3,
                    gridRow: { xs: record ? 2 : 1 },
                  }}
                >
                  {record ? (
                    <Chip
                      size="small"
                      sx={{ maxWidth: "100%" }}
                      label={record.value}
                      color={blocking ? "error" : "default"}
                      variant={blocking ? "filled" : "outlined"}
                    />
                  ) : (
                    <Typography variant="body2" sx={{ opacity: 0.5 }}>
                      blank
                    </Typography>
                  )}
                  {when && (
                    <Typography
                      variant="caption"
                      sx={{
                        display: "block",
                        mt: 0.25,
                        color:
                          phase === "on" ? "text.secondary" : "warning.main",
                      }}
                    >
                      {phase === "ended"
                        ? "ended · "
                        : phase === "upcoming"
                          ? "starts · "
                          : ""}
                      {when}
                    </Typography>
                  )}
                  {/* phone: who / when goes under the value, so it can't run into the switch */}
                  {record && (
                    <Typography
                      variant="caption"
                      sx={{
                        display: { xs: "block", md: "none" },
                        opacity: 0.6,
                        mt: 0.25,
                        lineHeight: 1.3,
                      }}
                    >
                      {formatDateTime(record.updatedAt)} · {record.updatedBy}
                      {!blocking && phase === "on" && " · doesn't block"}
                    </Typography>
                  )}
                </Box>
                {record && (
                  <Typography
                    variant="caption"
                    sx={{
                      display: { xs: "none", md: "block" },
                      opacity: 0.6,
                      minWidth: 0,
                    }}
                    noWrap
                  >
                    {formatDateTime(record.updatedAt)} · {record.updatedBy}
                    {!blocking && phase === "on" && " · doesn't block"}
                  </Typography>
                )}
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>

      <ConfirmDialog
        open={confirmClearAll}
        title={`Clear all blocked fields on ${vehicle.mid}?`}
        message="Every blocked field goes back to blank."
        confirmLabel="Clear all"
        onConfirm={clearAll}
        onClose={() => setConfirmClearAll(false)}
      />
    </Box>
  );
};

// MASS BLOCK: several vehicles ticked in the list. Pick the fields, type the
// value (+ ICT dates), then block them all - or clear those fields on all.
const BulkBlocker = ({ list, clear }) => {
  const { vehicles, blockVehicles, disregards } = useVehicles();
  const [fields, setFields] = useState([]);
  const [value, setValue] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [confirm, setConfirm] = useState(null); // "block" | "clear"

  const suggestions = useMemo(() => {
    const today = isoDate();
    const names = fields.length ? fields : BLOCK_FIELDS.map((f) => f.name);
    const values = new Set();
    for (const name of names) {
      for (const option of BLOCK_FIELDS.find((f) => f.name === name)?.options ??
        [])
        values.add(option);
      for (const v of vehicles) {
        const record = v.blocks?.[name];
        if (record?.value && blockWindow(record, today) === "on")
          values.add(record.value);
      }
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [fields, vehicles]);

  const dated = fields.some(isDated);
  const dateError =
    dated && from && until && until < from ? "Until can't be before From." : "";
  const toggle = (name) => {
    const on = fields.includes(name);
    setFields(on ? fields.filter((f) => f !== name) : [...fields, name]);
    if (!on && isDated(name) && !from) setFrom(isoDate());
  };

  const v = value.trim().toUpperCase();
  // vehicles that already have something in the chosen fields (it gets replaced / cleared)
  const filled = list.filter((veh) =>
    fields.some((f) => veh.blocks?.[f]?.value),
  );
  // vehicles of a type that disregards a chosen field: the value is set but doesn't count
  const ignoredFor = list.filter((veh) => {
    const off = new Set([
      ...disregardsFor(disregards, veh.type),
      ...(veh.ignoredBlocks ?? []),
    ]);
    return fields.some((f) => off.has(f));
  });
  const notBlocking = fields
    .map((name) => BLOCK_FIELDS.find((f) => f.name === name))
    .filter((f) => f?.blockValues && v && !blocksVehicle(f, v))
    .map((f) => `${f.name} only blocks for ${f.blockValues.join(" / ")}`);

  const run = async (kind) => {
    setConfirm(null);
    setBusy(true);
    setMessage(null);
    const blocks = Object.fromEntries(
      fields.map((f) => [
        f,
        kind === "clear"
          ? null
          : isDated(f)
            ? { value: v, from, until }
            : { value: v },
      ]),
    );
    try {
      const saved = await blockVehicles(
        list.map((x) => x.id),
        blocks,
      );
      const when =
        kind === "block" && dated ? blockDatesText({ from, until }) : "";
      setMessage({
        severity: "success",
        text:
          kind === "clear"
            ? `${fields.join(", ")} cleared on ${saved.length} vehicle(s).`
            : `${fields.join(", ")} set to "${v}"${when ? ` (${when})` : ""} on ${saved.length} vehicle(s).`,
      });
      setFields([]);
      setValue("");
      setFrom("");
      setUntil("");
    } catch (err) {
      setMessage({
        severity: err.cancelled ? "info" : "error",
        text: err.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const n = list.length;
  const mids =
    list.length > 20
      ? `${list
          .slice(0, 20)
          .map((x) => x.mid)
          .join(", ")} and ${list.length - 20} more`
      : list.map((x) => x.mid).join(", ");
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          1. Fields
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          {BLOCK_FIELDS.map((f) => {
            const on = fields.includes(f.name);
            const already = list.filter(
              (veh) => veh.blocks?.[f.name]?.value,
            ).length;
            return (
              <Chip
                key={f.name}
                label={already ? `${f.name} (${already} set)` : f.name}
                color={on ? "error" : "default"}
                variant={on ? "filled" : "outlined"}
                onClick={() => toggle(f.name)}
                sx={{ fontWeight: 700 }}
              />
            );
          })}
        </Box>
      </Box>

      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          2. Value{dated ? " and ICT dates" : ""}
        </Typography>
        <Box
          sx={{
            display: "flex",
            gap: 2,
            flexWrap: "wrap",
            alignItems: "flex-start",
          }}
        >
          <Autocomplete
            freeSolo
            size="small"
            options={suggestions}
            inputValue={value}
            onInputChange={(e, next) => setValue((next ?? "").toUpperCase())}
            sx={{ flex: "1 1 220px", maxWidth: 340 }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Value"
                placeholder="e.g. EX WALLABY"
              />
            )}
          />
          {dated && (
            <>
              <TextField
                size="small"
                type="date"
                label="ICT from"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: 170 }}
              />
              <TextField
                size="small"
                type="date"
                label="ICT until"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
                error={!!dateError}
                helperText={dateError || (until ? "" : "Blank = until cleared")}
                slotProps={{
                  inputLabel: { shrink: true },
                  formHelperText: { sx: { m: 0, mt: 0.25 } },
                }}
                sx={{ width: 170 }}
              />
            </>
          )}
        </Box>
      </Box>

      {notBlocking.length > 0 && (
        <Alert severity="info">{notBlocking.join(". ")}.</Alert>
      )}
      {fields.length > 0 && filled.length > 0 && (
        <Alert severity="warning">
          {filled.length} of the {n} already have a value in{" "}
          {fields.length > 1 ? "these fields" : fields[0]}: blocking replaces
          it.
        </Alert>
      )}
      {fields.length > 0 && ignoredFor.length > 0 && (
        <Alert severity="info">
          {ignoredFor.length} of the {n} ignore{" "}
          {fields.length > 1 ? "one of these fields" : fields[0]} (Manage
          Disregards or the vehicle&apos;s own switch): the value is saved but
          won&apos;t block them.
        </Alert>
      )}
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}

      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
        <Button
          variant="contained"
          color="error"
          size="large"
          disabled={busy || !fields.length || !v || !!dateError}
          onClick={() => setConfirm("block")}
        >
          Block {n} vehicle{n === 1 ? "" : "s"}
        </Button>
        <Button
          variant="outlined"
          color="inherit"
          size="large"
          disabled={busy || !fields.length || !filled.length}
          onClick={() => setConfirm("clear")}
        >
          Clear {fields.length > 1 ? "these fields" : fields[0] || "fields"} on{" "}
          {n}
        </Button>
        <Box sx={{ flex: 1 }} />
        <Button color="inherit" onClick={clear} disabled={busy}>
          Done
        </Button>
      </Box>

      <ConfirmDialog
        open={!!confirm}
        title={
          confirm === "clear"
            ? `Clear ${fields.join(", ")} on ${n} vehicle(s)?`
            : `Block ${n} vehicle(s)?`
        }
        message={
          confirm === "clear"
            ? `${fields.join(", ")} goes back to blank on ${mids}.`
            : `${fields.join(", ")} = "${v}"${dated ? ` (${blockDatesText({ from, until }) || "no end date"})` : ""} on ${mids}.${filled.length ? ` ${filled.length} already have a value there - it gets replaced.` : ""}`
        }
        confirmLabel={confirm === "clear" ? "Clear" : "Block"}
        onConfirm={() => run(confirm)}
        onClose={() => setConfirm(null)}
      />
    </Box>
  );
};

const BlockedSummary = () => {
  const { vehicles } = useVehicles();
  const blocked = vehicles.filter(hasBlockRecord).length;
  return (
    <Typography sx={{ mb: 2 }}>
      <strong>{blocked}</strong> of {vehicles.length} vehicle(s) have a blocked
      field set.
    </Typography>
  );
};

const filters = [
  { value: "ALL", label: "All vehicles", test: () => true },
  { value: "BLOCKED", label: "With a blocked field", test: hasBlockRecord },
  {
    value: "CLEAR",
    label: "No blocked fields",
    test: (v) => !hasBlockRecord(v),
  },
];

const Blocked = () => (
  <VehicleWorkspace
    title="EDIT BLOCKED VEHICLES"
    subtitle="Tasking, self drive, TLOAN, overseas, standby and VOR status"
    summary={<BlockedSummary />}
    filters={filters}
    renderBadge={(v) => <BlockedChip vehicle={v} />}
    renderDetail={(v) => <BlockEditor vehicle={v} />}
    renderBulk={(list, clear) => <BulkBlocker list={list} clear={clear} />}
  />
);

export default Blocked;
