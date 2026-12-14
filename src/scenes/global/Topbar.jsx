import { useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import {
  Box,
  Button,
  ClickAwayListener,
  Portal,
  alpha,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography,
  useTheme,
  Divider,
  Switch,
} from "@mui/material";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import AccountCircleOutlinedIcon from "@mui/icons-material/AccountCircleOutlined";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import ManageAccountsOutlinedIcon from "@mui/icons-material/ManageAccountsOutlined";
import TableChartOutlinedIcon from "@mui/icons-material/TableChartOutlined";
import BlurOnOutlinedIcon from "@mui/icons-material/BlurOnOutlined";
import LabelOutlinedIcon from "@mui/icons-material/LabelOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import MenuOutlinedIcon from "@mui/icons-material/MenuOutlined";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import HubOutlinedIcon from "@mui/icons-material/HubOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import CheckIcon from "@mui/icons-material/Check";
import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import { usePrefs } from "../../prefs/PrefsContext";
import { switchThemeAnimated } from "../../utils/themeSwitch";
import { api } from "../../api/client";
import { NODES } from "../../../shared/nodes.js";
import { NavList } from "./Sidebar";
import {
  ColorModeContext,
  tokens,
  PANEL,
  BRAND,
  glassSurface,
} from "../../theme";
import { useAuth } from "../../auth/AuthContext";
import ChangePasswordDialog from "../../components/ChangePasswordDialog";
import MyAccountDialog from "../../components/MyAccountDialog";
import ArgusBrand from "../../components/ArgusBrand";
import ArgusMark from "../../components/ArgusMark";
import ClaimSheetDialog from "../../components/ClaimSheetDialog";

function formatGmt8Date(date = new Date()) {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Singapore",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);

  return `${formatted}`;
}

const Topbar = () => {
  const theme = useTheme();
  const { glass, colorLabels, toggleGlass, toggleColorLabels } = usePrefs();
  const colors = tokens(theme.palette.mode);
  const colorMode = useContext(ColorModeContext);
  const { user, logout, node, switchNode, leaveNode } = useAuth();
  const [nodeAnchor, setNodeAnchor] = useState(null); // Super Admin's node menu
  const [nodeCounts, setNodeCounts] = useState({}); // key -> { accounts, vehicles }
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const openNodes = (event) => {
    setNodeAnchor(event.currentTarget);
    api("/nodes/summary")
      .then((d) =>
        setNodeCounts(Object.fromEntries(d.nodes.map((n) => [n.key, n]))),
      )
      .catch(() => {});
  };
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false); // phone drop-down menu
  const barRef = useRef(null);
  const [menuTop, setMenuTop] = useState(64); // where the bar ends, for the menu under it
  useEffect(() => {
    if (!navOpen) return;
    const place = () =>
      setMenuTop(
        Math.round(barRef.current?.getBoundingClientRect().bottom ?? 64),
      );
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
    };
  }, [navOpen]);
  const { pathname } = useLocation();

  // new page: close the phone menu and start at the top
  useEffect(() => {
    setNavOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <ClickAwayListener onClickAway={() => setNavOpen(false)}>
      <Box
        ref={barRef}
        component="header"
        sx={{
          // on phones the bar stays at the top while scrolling, like a website header
          position: { xs: "sticky", md: "static" },
          top: 0,
          zIndex: theme.zIndex.appBar,
          backgroundColor: { xs: "background.default", md: "transparent" },
          // glass look: the bar stays readable over the page scrolling under it
          ...(theme.argus?.glass
            ? {
                backdropFilter: { xs: "blur(18px) saturate(165%)", md: "none" },
                WebkitBackdropFilter: {
                  xs: "blur(18px) saturate(165%)",
                  md: "none",
                },
              }
            : {}),
          boxShadow: {
            xs: navOpen ? 0 : `0 1px 0 ${theme.palette.divider}`,
            md: "none",
          },
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            px: { xs: 1, sm: 2 },
            py: { xs: 1, md: 2 },
            gap: { xs: 0.5, sm: 1 },
          }}
        >
          {/* PHONE ONLY: menu button + name (the sidebar is hidden below 900px) */}
          <Box
            sx={{
              display: { xs: "flex", md: "none" },
              alignItems: "center",
              gap: 0.5,
              minWidth: 0,
            }}
          >
            <IconButton
              aria-label={navOpen ? "Close menu" : "Open menu"}
              aria-expanded={navOpen}
              aria-controls="phone-menu"
              onClick={() => setNavOpen((open) => !open)}
            >
              {navOpen ? <CloseOutlinedIcon /> : <MenuOutlinedIcon />}
            </IconButton>
            <ArgusBrand
              size="xs"
              node={node?.key}
              color={colors.grey[100]}
              captionColor={colors.greenAccent[500]}
            />
          </Box>

          {/* Current GMT+8 date (inlined in Topbar so it appears on every page) */}
          <Box
            sx={{
              display: { xs: "none", sm: "inline-flex" },
              alignItems: "center",
              gap: 1,
              ml: { md: 1 },
              px: 1.5,
              py: 0.5,
              borderRadius: "4px",
              ...PANEL,
              border: `1px solid ${colors.primary[300] ?? colors.grey[700]}`,
              color: colors.grey[100],
              whiteSpace: "nowrap",
            }}
          >
            <CalendarTodayOutlinedIcon
              sx={{ fontSize: 19, color: colors.grey[300] }}
            />
            <Typography
              variant="body2"
              sx={{ fontWeight: 500, fontSize: "1.5rem" }}
            >
              {formatGmt8Date(now)}
            </Typography>
          </Box>

          <Box sx={{ flex: 1 }} />
          {/* which node you're in; the Super Admin can switch here */}
          {node && (
            <Button
              size="small"
              variant="outlined"
              color="secondary"
              startIcon={<HubOutlinedIcon />}
              endIcon={user.superAdmin ? <ExpandMoreIcon /> : null}
              onClick={user.superAdmin ? openNodes : undefined}
              disableRipple={!user.superAdmin}
              aria-label={
                user.superAdmin
                  ? `Node ${node.name} - switch node`
                  : `Node ${node.name}`
              }
              sx={{
                fontWeight: 800,
                letterSpacing: "0.06em",
                whiteSpace: "nowrap",
                cursor: user.superAdmin ? "pointer" : "default",
                mr: { xs: 0, sm: 1 },
                "& .MuiButton-startIcon": {
                  display: { xs: "none", sm: "inherit" },
                },
              }}
            >
              {node.name}
            </Button>
          )}
          <Menu
            anchorEl={nodeAnchor}
            open={!!nodeAnchor}
            onClose={() => setNodeAnchor(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
          >
            <Typography
              variant="caption"
              sx={{ px: 2, py: 0.5, display: "block", opacity: 0.7 }}
            >
              Super Admin: switch node
            </Typography>
            {NODES.map((n) => {
              const c = nodeCounts[n.key];
              return (
                <MenuItem
                  key={n.key}
                  selected={n.key === node?.key}
                  onClick={() => {
                    setNodeAnchor(null);
                    if (n.key !== node?.key) switchNode(n.key);
                  }}
                  sx={{ minWidth: 240 }}
                >
                  <ListItemIcon sx={{ minWidth: 44 }}>
                    <ArgusMark size={30} node={n.key} animate={false} />
                  </ListItemIcon>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontWeight: 700 }}>{n.name}</Typography>
                    {c && c.accounts !== null && (
                      <Typography variant="caption" sx={{ opacity: 0.7 }}>
                        {c.accounts} account(s) · {c.vehicles} vehicle(s)
                      </Typography>
                    )}
                  </Box>
                  {n.key === node?.key && (
                    <CheckIcon fontSize="small" sx={{ ml: 1, opacity: 0.8 }} />
                  )}
                </MenuItem>
              );
            })}
          </Menu>
          <IconButton
            onClick={(e) => switchThemeAnimated(e, colorMode.toggleColorMode)}
            title="Switch light / dark mode"
            aria-label="Switch light / dark mode"
          >
            {theme.palette.mode === "dark" ? (
              <DarkModeOutlinedIcon />
            ) : (
              <LightModeOutlinedIcon />
            )}
          </IconButton>

          <Button
            color="inherit"
            startIcon={<AccountCircleOutlinedIcon />}
            onClick={(e) => setMenuAnchor(e.currentTarget)}
            aria-label="Account menu"
            sx={{
              textTransform: "none",
              color: colors.grey[100],
              minWidth: 0,
              // icon only on phones
              "& .MuiButton-startIcon": { mr: { xs: 0, sm: 1 } },
            }}
          >
            <Box
              sx={{
                textAlign: "left",
                lineHeight: 1.2,
                display: { xs: "none", sm: "block" },
              }}
            >
              <Typography component="div" sx={{ fontWeight: 600 }}>
                {user.name}
              </Typography>
              <Typography
                component="div"
                variant="caption"
                sx={{ color: colors.greenAccent[400] }}
              >
                {user.roleLabel}
              </Typography>
            </Box>
          </Button>

          <Menu
            anchorEl={menuAnchor}
            open={!!menuAnchor}
            onClose={() => setMenuAnchor(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
          >
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                setAccountOpen(true);
              }}
            >
              <ListItemIcon>
                <ManageAccountsOutlinedIcon fontSize="small" />
              </ListItemIcon>
              My account (name &amp; username)
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                setSheetOpen(true);
              }}
            >
              <ListItemIcon>
                <TableChartOutlinedIcon fontSize="small" />
              </ListItemIcon>
              My worksheet
              {user.sheets?.length ? ` (${user.sheets.join(", ")})` : ""}
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                setPasswordOpen(true);
              }}
            >
              <ListItemIcon>
                <KeyOutlinedIcon fontSize="small" />
              </ListItemIcon>
              Change password
            </MenuItem>
            {!user.superAdmin && (
              <MenuItem
                onClick={() => {
                  setMenuAnchor(null);
                  leaveNode(); // back to the node picker (logs out of this node)
                }}
              >
                <ListItemIcon>
                  <HubOutlinedIcon fontSize="small" />
                </ListItemIcon>
                Change node
              </MenuItem>
            )}
            <Divider />
            {/* look-and-feel switches (kept in this browser) - the menu stays open to see the change */}
            <MenuItem onClick={toggleGlass} aria-label="Glass effect on or off">
              <ListItemIcon>
                <BlurOnOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <Box sx={{ flex: 1, pr: 1 }}>Glass effect</Box>
              <Switch
                size="small"
                checked={glass}
                tabIndex={-1}
                sx={{ pointerEvents: "none" }}
              />
            </MenuItem>
            <MenuItem
              onClick={toggleColorLabels}
              aria-label="Coloured stat labels on or off"
            >
              <ListItemIcon>
                <LabelOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <Box sx={{ flex: 1, pr: 1 }}>Coloured stat labels</Box>
              <Switch
                size="small"
                checked={colorLabels}
                tabIndex={-1}
                sx={{ pointerEvents: "none" }}
              />
            </MenuItem>
            <Divider />
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                logout();
              }}
            >
              <ListItemIcon>
                <LogoutOutlinedIcon fontSize="small" />
              </ListItemIcon>
              Log out
            </MenuItem>
          </Menu>

          <ChangePasswordDialog
            open={passwordOpen}
            onClose={() => setPasswordOpen(false)}
          />
          {accountOpen && (
            <MyAccountDialog onClose={() => setAccountOpen(false)} />
          )}
          {sheetOpen && (
            <ClaimSheetDialog onClose={() => setSheetOpen(false)} />
          )}
        </Box>

        {/* PHONE ONLY: second row with what the laptop bar shows - today's date and who is logged in */}
        <Box
          sx={{
            display: { xs: "flex", sm: "none" },
            alignItems: "center",
            gap: 1,
            px: 2,
            pb: 1,
            mt: -0.5,
            minWidth: 0,
          }}
        >
          <Box
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.75,
              px: 1,
              py: 0.25,
              ...PANEL,
              border: `1px solid ${colors.primary[300] ?? colors.grey[700]}`,
              color: colors.grey[100],
              whiteSpace: "nowrap",
            }}
          >
            <CalendarTodayOutlinedIcon
              sx={{ fontSize: 15, color: colors.grey[300] }}
            />
            <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 13 }}>
              {formatGmt8Date(now)}
            </Typography>
          </Box>
          <Box sx={{ flex: 1 }} />
          <Box sx={{ textAlign: "right", lineHeight: 1.15, minWidth: 0 }}>
            <Typography
              component="div"
              noWrap
              sx={{ fontWeight: 600, fontSize: 13, color: colors.grey[100] }}
            >
              {user.name}
            </Typography>
            <Typography
              component="div"
              noWrap
              variant="caption"
              sx={{ color: colors.greenAccent[400], fontSize: 11 }}
            >
              {user.roleLabel}
            </Typography>
          </Box>
        </Box>

        {/* PHONE DROP-DOWN MENU: a floating frosted-glass sheet under the bar; the page
        behind is dimmed and blurred (tap it to close). Opens with a short slide,
        closes instantly so the new page shows straight away. */}
        {navOpen && (
          <Portal>
            <Box sx={{ display: { md: "none" } }}>
              <Box
                aria-hidden
                onClick={() => setNavOpen(false)}
                sx={{
                  position: "fixed",
                  inset: 0,
                  top: menuTop,
                  zIndex: theme.zIndex.appBar - 1,
                  bgcolor:
                    theme.palette.mode === "dark"
                      ? "rgba(0,0,0,.45)"
                      : "rgba(10,30,30,.25)",
                  backdropFilter: "blur(6px)",
                  WebkitBackdropFilter: "blur(6px)",
                  animation: "argusFade .18s ease-out",
                  "@keyframes argusFade": {
                    from: { opacity: 0 },
                    to: { opacity: 1 },
                  },
                }}
              />
              <Box
                id="phone-menu"
                role="dialog"
                aria-label="Menu"
                sx={{
                  position: "fixed",
                  top: menuTop + 8,
                  left: 10,
                  right: 10,
                  zIndex: theme.zIndex.appBar,
                  maxHeight: `calc(100dvh - ${menuTop + 24}px)`,
                  overflowY: "auto",
                  pb: 9, // the last link can scroll clear of the chat button
                  borderRadius: "22px",
                  bgcolor: "background.paper",
                  border: `1px solid ${theme.palette.divider}`,
                  boxShadow: "0 24px 60px rgba(0,0,0,.5)",
                  ...glassSurface(theme, "popup"),
                  animation: "argusDrop .2s cubic-bezier(.2,.8,.2,1)",
                  "@keyframes argusDrop": {
                    from: {
                      opacity: 0,
                      transform: "translateY(-10px) scale(.98)",
                    },
                    to: { opacity: 1, transform: "none" },
                  },
                }}
              >
                {/* who's logged in */}
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    m: 1.25,
                    mb: 0.5,
                    p: 1.5,
                    borderRadius: "16px",
                    background: `linear-gradient(120deg, ${alpha(BRAND.accent, 0.28)}, ${alpha(BRAND.accent2, 0.12)})`,
                    border: `1px solid ${alpha(BRAND.accentText, 0.25)}`,
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 800,
                      color: "#fff",
                      background: `linear-gradient(140deg, ${BRAND.logoFrom}, ${BRAND.logoTo})`,
                      boxShadow: `0 0 16px ${alpha(BRAND.logoFrom, 0.5)}`,
                      flexShrink: 0,
                    }}
                  >
                    {user.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0].toUpperCase())
                      .join("")}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 800, fontSize: 16 }}>
                      {user.name}
                    </Typography>
                    <Typography
                      noWrap
                      variant="caption"
                      sx={{ color: BRAND.accentText, fontWeight: 600 }}
                    >
                      {user.roleLabel}
                      {node ? ` · ${node.name}` : ""}
                    </Typography>
                  </Box>
                </Box>
                <NavList phone onNavigate={() => setNavOpen(false)} />
              </Box>
            </Box>
          </Portal>
        )}
      </Box>
    </ClickAwayListener>
  );
};

export default Topbar;
