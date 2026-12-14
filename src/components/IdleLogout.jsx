import { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Typography,
} from "@mui/material";
import TimerOutlinedIcon from "@mui/icons-material/TimerOutlined";
import { useAuth } from "../auth/AuthContext";

// Logs out after 15 minutes without activity (no tap, click, key or scroll).
// A minute before, a warning counts down with "Stay logged in". The time of the
// last activity is shared by every open ARGUS tab, and is checked again as soon
// as a sleeping phone / hidden tab comes back.
export const IDLE_MINUTES = 15;
const IDLE_MS = IDLE_MINUTES * 60 * 1000;
const WARN_MS = 60 * 1000;
const KEY = "argus.lastActive";

export const markActive = () => {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage blocked: this tab still keeps its own time */
  }
};
const lastActive = (fallback) => {
  try {
    return Number(localStorage.getItem(KEY)) || fallback;
  } catch {
    return fallback;
  }
};

export default function IdleLogout() {
  const { user, logout } = useAuth();
  // this tab's own last activity - starting from the last use saved by any tab,
  // so reopening ARGUS long after it was last used logs out straight away
  const mine = useRef(lastActive(Date.now()));
  const [left, setLeft] = useState(null); // ms left while the warning shows
  const warning = left !== null;
  const warningRef = useRef(false);
  warningRef.current = warning;

  const signOut = useCallback(async () => {
    try {
      sessionStorage.setItem("argus.logoutReason", "idle");
    } catch {
      /* ignore */
    }
    setLeft(null);
    await logout();
  }, [logout]);

  const stay = () => {
    mine.current = Date.now();
    markActive();
    setLeft(null);
  };

  useEffect(() => {
    if (!user) return;
    let lastWrite = 0;
    // real use only - the app's own background refresh doesn't count
    const active = (e) => {
      // while the warning shows, moving the mouse or scrolling doesn't cancel it
      if (
        warningRef.current &&
        (e.type === "mousemove" || e.type === "scroll" || e.type === "wheel")
      )
        return;
      const now = Date.now();
      mine.current = now;
      if (now - lastWrite > 5000) {
        lastWrite = now;
        markActive();
      }
      if (warningRef.current) setLeft(null);
    };
    const check = () => {
      const idle =
        Date.now() - Math.max(mine.current, lastActive(mine.current));
      if (idle >= IDLE_MS) signOut();
      else if (idle >= IDLE_MS - WARN_MS) setLeft(IDLE_MS - idle);
      else if (warningRef.current) setLeft(null);
    };
    const events = [
      "pointerdown",
      "keydown",
      "wheel",
      "touchstart",
      "scroll",
      "mousemove",
    ];
    events.forEach((ev) =>
      window.addEventListener(ev, active, { passive: true, capture: true }),
    );
    const onShow = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    check(); // e.g. the app was reopened long after the last use
    const timer = setInterval(check, 1000);
    return () => {
      events.forEach((ev) =>
        window.removeEventListener(ev, active, { capture: true }),
      );
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
      clearInterval(timer);
    };
  }, [user, signOut]);

  if (!user || !warning) return null;
  const secs = Math.max(0, Math.ceil(left / 1000));
  return (
    <Dialog open maxWidth="xs" fullWidth onClose={stay}>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <TimerOutlinedIcon color="warning" /> Still there?
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          You haven&rsquo;t used ARGUS for a while. For security you&rsquo;ll be
          logged out in{" "}
          <b>
            {secs} second{secs === 1 ? "" : "s"}
          </b>
          .
        </Typography>
        <Box>
          <LinearProgress
            variant="determinate"
            value={(left / WARN_MS) * 100}
            color="warning"
            sx={{ height: 8, borderRadius: 4 }}
          />
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={signOut}>
          Log out now
        </Button>
        <Button variant="contained" color="secondary" onClick={stay} autoFocus>
          Stay logged in
        </Button>
      </DialogActions>
    </Dialog>
  );
}
