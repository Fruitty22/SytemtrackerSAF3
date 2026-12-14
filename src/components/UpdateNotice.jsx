import { useEffect, useState } from "react";
import { Alert, Button, Snackbar } from "@mui/material";

// A tab left open keeps running the version it loaded. When a newer ARGUS has
// been deployed (the page's script file name changes with every build), say so
// and offer a reload.
const scriptOf = (html) =>
  html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1] ?? null;

export default function UpdateNotice() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const mine = document
      .querySelector('script[type="module"][src*="/assets/"]')
      ?.getAttribute("src");
    if (!mine) return; // dev server: nothing to compare
    let stopped = false;
    const check = async () => {
      if (stopped || document.hidden) return;
      try {
        const res = await fetch(`/index.html?v=${Date.now()}`, {
          cache: "no-store",
        });
        const latest = scriptOf(await res.text());
        if (latest && latest !== mine) setReady(true);
      } catch {
        /* offline: try again later */
      }
    };
    const timer = setInterval(check, 3 * 60 * 1000);
    const onShow = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onShow);
    check();
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  return (
    <Snackbar
      open={ready}
      anchorOrigin={{ vertical: "top", horizontal: "center" }}
    >
      <Alert
        severity="info"
        variant="filled"
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => window.location.reload()}
            sx={{ fontWeight: 800 }}
          >
            Reload
          </Button>
        }
      >
        A new version of ARGUS is ready.
      </Alert>
    </Snackbar>
  );
}
