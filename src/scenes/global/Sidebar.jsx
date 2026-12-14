import { useState } from "react";
import { Link, useLocation } from "react-router";
import {
  Avatar,
  Box,
  ButtonBase,
  Collapse,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
  useMediaQuery,
  useTheme,
  alpha,
} from "@mui/material";
import MenuOutlinedIcon from "@mui/icons-material/MenuOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { tokens, BRAND, glassSurface } from "../../theme";
import { useAuth } from "../../auth/AuthContext";
import ArgusBrand from "../../components/ArgusBrand";
import { canOpen, navSections } from "../../navigation";
import { useVehicles } from "../../data/VehiclesContext";

const WIDTH = 270;
const COLLAPSED_WIDTH = 80;

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

const Item = ({ title, to, icon: Icon, collapsed, onNavigate, phone }) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const { pathname } = useLocation();
  const active = pathname === to;
  const dark = theme.palette.mode === "dark";

  // phone menu: big thumb-sized rows, the icon in a small tinted tile, the
  // current page lit up in teal
  if (phone) {
    return (
      <ListItemButton
        component={Link}
        to={to}
        onClick={onNavigate}
        sx={{
          minHeight: 52,
          mx: 1,
          my: 0.25,
          px: 1.25,
          borderRadius: "14px",
          gap: 1.5,
          color: active ? (dark ? "#fff" : BRAND.accent2) : colors.grey[100],
          background: active
            ? `linear-gradient(90deg, ${alpha(BRAND.accent, dark ? 0.42 : 0.22)}, ${alpha(BRAND.accent, 0.06)})`
            : "transparent",
          boxShadow: active
            ? `inset 0 0 0 1px ${alpha(BRAND.accentText, 0.45)}, 0 6px 18px ${alpha(BRAND.accent, 0.25)}`
            : "none",
          transition: "background .15s",
          "&:hover, &:active": {
            background: active ? undefined : alpha(BRAND.accentText, 0.1),
          },
        }}
      >
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: "10px",
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            color: active ? "#fff" : BRAND.accentText,
            background: active
              ? `linear-gradient(140deg, ${BRAND.logoFrom}, ${BRAND.logoTo})`
              : alpha(BRAND.accentText, dark ? 0.12 : 0.14),
            boxShadow: active
              ? `0 0 14px ${alpha(BRAND.logoFrom, 0.55)}`
              : "none",
          }}
        >
          <Icon fontSize="small" />
        </Box>
        <ListItemText
          primary={title}
          slotProps={{
            primary: { sx: { fontWeight: active ? 700 : 500, fontSize: 16 } },
          }}
        />
        {active && (
          <Box
            sx={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              bgcolor: BRAND.accentText,
              boxShadow: `0 0 10px ${BRAND.accentText}`,
            }}
          />
        )}
      </ListItemButton>
    );
  }

  return (
    <ListItemButton
      component={Link}
      to={to}
      onClick={onNavigate}
      title={collapsed ? title : undefined}
      sx={{
        py: "5px",
        pl: "20px",
        pr: collapsed ? "20px" : { md: "12px", lg: "35px" }, // small laptops: room for the full name
        color: active ? BRAND.accentText : colors.grey[100],
        backgroundColor: "transparent",
        "&:hover": { backgroundColor: "transparent", color: "#868dfb" },
      }}
    >
      <ListItemIcon
        sx={{ color: "inherit", minWidth: 0, mr: collapsed ? 0 : "15px" }}
      >
        <Icon />
      </ListItemIcon>
      {!collapsed && (
        <ListItemText
          primary={title}
          slotProps={{
            primary: {
              sx: { fontSize: { md: 14, lg: undefined }, lineHeight: 1.3 },
            },
          }}
        />
      )}
    </ListItemButton>
  );
};

// A group heading. Click it to fold the group away; the chevron shows which way.
const SectionTitle = ({
  children,
  collapsed,
  phone,
  open,
  onToggle,
  count,
}) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  if (collapsed)
    return (
      <Divider
        sx={{ mx: 2, my: 1, borderColor: alpha(colors.grey[300], 0.25) }}
      />
    );
  return (
    <ButtonBase
      onClick={onToggle}
      aria-expanded={open}
      sx={{
        display: "flex",
        alignItems: "center",
        width: phone ? "auto" : "calc(100% - 20px)",
        textAlign: "left",
        gap: 0.5,
        m: phone ? "14px 12px 4px 22px" : "15px 0 5px 20px",
        borderRadius: "6px",
        color: colors.grey[300],
        "&:hover": { color: BRAND.accentText },
      }}
    >
      <Typography
        variant={phone ? undefined : "h6"}
        sx={
          phone
            ? {
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: ".16em",
                textTransform: "uppercase",
                color: "inherit",
              }
            : { color: "inherit" }
        }
      >
        {children}
      </Typography>
      {!open && (
        <Typography
          component="span"
          sx={{
            fontSize: 11,
            fontWeight: 700,
            px: 0.75,
            borderRadius: "8px",
            bgcolor: alpha(BRAND.accentText, 0.14),
            color: BRAND.accentText,
          }}
        >
          {count}
        </Typography>
      )}
      <ExpandMoreIcon
        sx={{
          ml: "auto",
          fontSize: 18,
          transition: "transform .2s",
          transform: open ? "none" : "rotate(-90deg)",
        }}
      />
    </ButtonBase>
  );
};

// Which groups the user folded away, remembered on this browser.
const FOLD_KEY = "argus.nav.folded";
const readFolded = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(FOLD_KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    /* storage blocked - use the default */
  }
  return ["Settings"]; // settings are rarely needed, so they start folded
};

// The page links. Used by the desktop sidebar and by the phone drop-down menu.
export const NavList = ({ collapsed = false, onNavigate, phone = false }) => {
  const { user } = useAuth();
  const { keys } = useVehicles();
  const { pathname } = useLocation();
  const features = { keyPress: keys.enabled };
  const [folded, setFolded] = useState(readFolded);
  const toggle = (title) =>
    setFolded((prev) => {
      const next = prev.includes(title)
        ? prev.filter((t) => t !== title)
        : [...prev, title];
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(next));
      } catch {
        /* not saved - fine */
      }
      return next;
    });
  let shown = 0;
  return (
    <List
      component="nav"
      disablePadding
      sx={{ pl: collapsed || phone ? 0 : { md: 0, lg: "10%" }, pb: 2 }}
    >
      {navSections.map((section, index) => {
        const items = section.items.filter((item) =>
          canOpen(user, item.key, features),
        );
        if (items.length === 0) return null;
        // the group holding the page you're on never folds; the icon-only sidebar shows everything
        const current = items.some((item) => item.to === pathname);
        const open = collapsed || current || !folded.includes(section.title);
        const first = shown++ === 0;
        return (
          <Box key={section.title ?? index}>
            {section.title && !(collapsed && first) && (
              <SectionTitle
                collapsed={collapsed}
                phone={phone}
                open={open}
                count={items.length}
                onToggle={() => !current && toggle(section.title)}
              >
                {section.title}
              </SectionTitle>
            )}
            <Collapse in={open} timeout={180}>
              {items.map((item) => (
                <Item
                  key={item.key}
                  title={item.title}
                  to={item.to}
                  icon={item.icon}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                  phone={phone}
                />
              ))}
            </Collapse>
          </Box>
        );
      })}
    </List>
  );
};

// Desktop / tablet only. On phones (below 900px) the Topbar's menu button
// opens the same links as a drop-down panel instead.
const Sidebar = () => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const { user, node } = useAuth(); // each node shows its own logo
  const [isCollapsed, setIsCollapsed] = useState(false);
  // on phones the sidebar isn't drawn at all (not just hidden), so pages open faster
  const isPhone = useMediaQuery(theme.breakpoints.down("md"), { noSsr: true });
  // laptops (short screens): the profile shrinks to one line so the whole menu fits
  const short = useMediaQuery("(max-height: 900px)", { noSsr: true });
  if (isPhone) return null;

  return (
    <Box
      component="aside"
      sx={{
        display: { xs: "none", md: "block" },
        // a bit narrower on small laptops / tablets in landscape
        width: isCollapsed ? COLLAPSED_WIDTH : { md: 240, lg: WIDTH },
        flexShrink: 0,
        height: "100vh",
        position: "sticky",
        top: 0,
        overflowX: "hidden",
        overflowY: "auto",
        backgroundColor: colors.primary[400],
        // glass look: frosted, with a light edge on the right only
        ...(theme.argus?.glass
          ? {
              ...glassSurface(theme, "panel"),
              borderRadius: 0,
              border: "none",
              borderRight: glassSurface(theme, "panel").border,
              boxShadow: "none",
            }
          : {}),
        transition: theme.transitions.create("width", {
          duration: theme.transitions.duration.shorter,
        }),
      }}
    >
      {/* LOGO AND MENU ICON */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: isCollapsed ? "center" : "space-between",
          m: "10px 0 20px 0",
          pl: isCollapsed ? 0 : "20px",
          pr: isCollapsed ? 0 : "15px",
          minHeight: 48,
        }}
      >
        {!isCollapsed && (
          <ArgusBrand
            size="sm"
            node={node?.key}
            color={colors.grey[100]}
            captionColor={colors.greenAccent[500]}
          />
        )}
        <IconButton
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setIsCollapsed((prev) => !prev)}
        >
          <MenuOutlinedIcon />
        </IconButton>
      </Box>

      {/* LOGGED IN COMMANDER */}
      {!isCollapsed && short && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            mx: "16px",
            mb: "8px",
            p: "8px 10px",
            borderRadius: "12px",
            bgcolor: alpha(colors.grey[100], 0.05),
          }}
        >
          <Avatar
            sx={{
              width: 40,
              height: 40,
              fontSize: 16,
              bgcolor: colors.blueAccent[600],
              color: colors.grey[100],
            }}
          >
            {initials(user.name)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              noWrap
              sx={{ color: colors.grey[100], fontWeight: 700, fontSize: 15 }}
            >
              {user.name}
            </Typography>
            <Typography
              noWrap
              sx={{ color: colors.greenAccent[500], fontSize: 12.5 }}
            >
              {user.roleLabel}
            </Typography>
          </Box>
        </Box>
      )}
      {!isCollapsed && !short && (
        <Box sx={{ mb: "25px" }}>
          <Box sx={{ display: "flex", justifyContent: "center" }}>
            <Avatar
              sx={{
                width: 100,
                height: 100,
                fontSize: 36,
                bgcolor: colors.blueAccent[600],
                color: colors.grey[100],
              }}
            >
              {initials(user.name)}
            </Avatar>
          </Box>
          <Box sx={{ textAlign: "center" }}>
            <Typography
              variant="h2"
              sx={{
                color: colors.grey[100],
                fontWeight: "bold",
                m: "10px 0 0 0",
              }}
            >
              {user.name}
            </Typography>
            <Typography variant="h5" sx={{ color: colors.greenAccent[500] }}>
              {user.roleLabel}
            </Typography>
          </Box>
        </Box>
      )}

      {/* MENU (only the pages this account may open) */}
      <NavList collapsed={isCollapsed} />
    </Box>
  );
};

export default Sidebar;
