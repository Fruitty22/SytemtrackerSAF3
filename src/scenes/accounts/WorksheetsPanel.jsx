import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useTheme,
} from "@mui/material";
import DriveFileRenameOutlineOutlinedIcon from "@mui/icons-material/DriveFileRenameOutlineOutlined";
import { tokens, PANEL } from "../../theme";
import { api } from "../../api/client";

const KEEP = "__keep__";
const BAD_CHARS = /[\\/?*:[\]]/;

// ---- Rename a worksheet, and optionally hand it to the next Fleet Commander
const RenameDialog = ({ sheet, accounts, onClose, onDone }) => {
  const [name, setName] = useState(sheet.name);
  const [nameTouched, setNameTouched] = useState(false);
  const [handoverTo, setHandoverTo] = useState(KEEP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const target = accounts.find((a) => a.id === handoverTo);
  const managerIds = sheet.managers.map((m) => m.id);
  const trimmed = name.trim();
  const problem = !trimmed
    ? "Type the new name."
    : trimmed.length > 31
      ? `Too long for an Excel tab (${trimmed.length}/31 characters).`
      : BAD_CHARS.test(trimmed)
        ? "Can't contain \\ / ? * : [ or ]."
        : "";
  const unchanged = trimmed === sheet.name && handoverTo === KEEP;

  // picking the next commander suggests their name for the sheet
  const pickTarget = (id) => {
    setHandoverTo(id);
    const next = accounts.find((a) => a.id === id);
    if (next && !nameTouched) setName(next.name.slice(0, 31));
    if (!next && !nameTouched) setName(sheet.name);
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api("/sheets/rename", {
        method: "POST",
        body: {
          from: sheet.name,
          to: trimmed,
          ...(target ? { handoverTo: target.id } : {}),
        },
      });
      onDone(res);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Rename worksheet</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2, opacity: 0.85 }}>
          <b>{sheet.name}</b> · {sheet.vehicles} vehicle(s) ·{" "}
          {sheet.managers.length
            ? `managed by ${sheet.managers.map((m) => m.name).join(" & ")}`
            : "nobody linked yet"}
        </Typography>

        <TextField
          select
          fullWidth
          label="Hand over to (optional)"
          value={handoverTo}
          onChange={(e) => pickTarget(e.target.value)}
          helperText={
            target
              ? `${target.name} takes this worksheet and its vehicles${
                  sheet.managers.filter((m) => m.id !== target.id).length
                    ? `; ${sheet.managers
                        .filter((m) => m.id !== target.id)
                        .map((m) => m.name)
                        .join(" & ")} will no longer manage it`
                    : ""
                }.`
              : "Keep the same account(s) and only change the name."
          }
          sx={{ mb: 2.5 }}
        >
          <MenuItem value={KEEP}>
            <em>Keep current account(s)</em>
          </MenuItem>
          {accounts
            .filter(
              (a) => !managerIds.includes(a.id) || sheet.managers.length > 1,
            )
            .map((a) => (
              <MenuItem key={a.id} value={a.id}>
                {a.name}
                {a.role === "admin" ? " (Admin)" : ""}
              </MenuItem>
            ))}
        </TextField>

        <TextField
          fullWidth
          autoFocus
          label="New worksheet name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameTouched(true);
          }}
          error={!!problem && nameTouched}
          helperText={
            (nameTouched && problem) ||
            "Changes it on every account and vehicle. Excel files that still use the old tab name keep importing into this worksheet."
          }
          inputProps={{ maxLength: 40 }}
        />
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="secondary"
          onClick={save}
          disabled={busy || !!problem || unchanged}
        >
          {target ? "Rename and hand over" : "Rename"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ---- Every worksheet: who has it, how many vehicles, and a rename button
const WorksheetsPanel = ({ accounts, reloadKey, onChanged }) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const [sheets, setSheets] = useState(null);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState(null);
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    try {
      setSheets((await api("/sheets/overview")).sheets ?? []);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const sorted = useMemo(
    () => [...accounts].sort((a, b) => a.name.localeCompare(b.name)),
    [accounts],
  );

  return (
    <Box sx={{ mt: "30px" }}>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>
        Worksheets {sheets ? `(${sheets.length})` : ""}
      </Typography>
      <Typography sx={{ color: colors.grey[300], mb: 1.5 }}>
        When a Fleet Commander changes, rename their worksheet and hand it to
        the next commander - the vehicles go with it.
      </Typography>
      {done && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setDone("")}>
          {done}
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <Box sx={{ ...PANEL, overflowX: "auto" }}>
        {sheets && sheets.length === 0 ? (
          <Typography sx={{ p: 2, color: colors.grey[300] }}>
            No worksheets yet - they appear after an Excel import, or when an
            account is linked to one.
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Worksheet</TableCell>
                <TableCell align="right">Vehicles</TableCell>
                <TableCell>Managed by</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {(sheets ?? []).map((s) => (
                <TableRow key={s.name} hover>
                  <TableCell sx={{ fontWeight: 600 }}>
                    {s.name}
                    {s.renamedFrom > 0 && (
                      <Chip
                        size="small"
                        label="renamed"
                        variant="outlined"
                        sx={{ ml: 1, height: 20, fontSize: 11 }}
                      />
                    )}
                  </TableCell>
                  <TableCell align="right">{s.vehicles}</TableCell>
                  <TableCell>
                    {s.managers.length ? (
                      s.managers.map((m) => m.name).join(" & ")
                    ) : (
                      <Typography
                        component="span"
                        sx={{ color: colors.grey[300], fontStyle: "italic" }}
                      >
                        nobody
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    <Button
                      size="small"
                      variant="outlined"
                      color="secondary"
                      startIcon={
                        <DriveFileRenameOutlineOutlinedIcon fontSize="small" />
                      }
                      onClick={() => setRenaming(s)}
                    >
                      Rename / hand over
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Box>

      {renaming && (
        <RenameDialog
          sheet={renaming}
          accounts={sorted}
          onClose={() => setRenaming(null)}
          onDone={async (res) => {
            const from = renaming.name;
            setRenaming(null);
            setDone(
              `"${from}" is now "${res.name}" (${res.vehicles} vehicle(s)).` +
                (res.handedTo
                  ? ` Handed over to ${res.handedTo}${res.handedFrom.length ? ` from ${res.handedFrom.join(" & ")}` : ""}; ${res.moved} vehicle(s) moved.`
                  : ""),
            );
            await Promise.all([load(), onChanged()]);
          }}
        />
      )}
    </Box>
  );
};

export default WorksheetsPanel;
