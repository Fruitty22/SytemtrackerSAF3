import { useState } from "react";
import { Alert, Button } from "@mui/material";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";

// A one-line tip shown where the work happens, until the user closes it
// (people start using a page straight away instead of reading a guide).
export default function PageTip({ id, children }) {
  const key = `argus.tip.${id}`;
  const [open, setOpen] = useState(() => {
    try {
      return !localStorage.getItem(key);
    } catch {
      return true;
    }
  });
  if (!open) return null;
  const close = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  };
  return (
    <Alert
      icon={<LightbulbOutlinedIcon fontSize="small" />}
      severity="info"
      variant="outlined"
      sx={{
        alignItems: "center",
        py: 0.25,
        "& .MuiAlert-message": { fontSize: 14 },
      }}
      action={
        <Button size="small" color="inherit" onClick={close}>
          Got it
        </Button>
      }
    >
      {children}
    </Alert>
  );
}
