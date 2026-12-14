import {
  Box,
  Chip,
  Typography,
  alpha,
  keyframes,
  useTheme,
} from "@mui/material";
import { tokens, BRAND, PANEL } from "../theme";
import { usePrefs } from "../prefs/PrefsContext";

// What each kind of number looks like - the same colours as the chips in the
// tables (AVAILABLE green, DEPLOYED blue, UNAVAILABLE red, BLOCKED red outline,
// maintenance items orange), so a colour means the same thing everywhere.
const TONES = {
  total: { palette: null, variant: "outlined" },
  available: { palette: "success", variant: "filled" },
  deployed: { palette: "info", variant: "filled" },
  tasking: { palette: "info", variant: "outlined" },
  unavailable: { palette: "error", variant: "filled" },
  blocked: { palette: "error", variant: "outlined" },
  maintenance: { palette: "warning", variant: "filled" },
};

// soft breathing glow around the selected box
const pulse = (c) => keyframes`
  0%, 100% { box-shadow: 0 0 0 2px ${c}, 0 0 14px ${alpha(c, 0.45)}, 0 0 34px ${alpha(c, 0.22)}; }
  50%      { box-shadow: 0 0 0 2px ${c}, 0 0 22px ${alpha(c, 0.7)}, 0 0 52px ${alpha(c, 0.35)}; }
`;

// A number with a coloured label, a coloured left edge and a light tint,
// used in the summary rows. tone = one of TONES (or pass color for anything else).
// active = the box matches the filter in use: it lights up and glows in its colour.
// onClick = the box works as a filter button (click to show only those vehicles).
// dense = three to a row and smaller on a phone, so the list below shows on the first screen
const StatBox = ({
  label,
  value,
  tone = "total",
  color,
  hint,
  active = false,
  onClick,
  dense = false,
}) => {
  const theme = useTheme();
  const colors = tokens(theme.palette.mode);
  const t = TONES[tone] ?? TONES.total;
  const accent = theme.palette.mode === "dark" ? BRAND.accentText : "#1c6f68"; // darker teal on light backgrounds
  const main = color ?? (t.palette ? theme.palette[t.palette].main : accent);
  const filled = t.variant === "filled";
  const { colorLabels } = usePrefs(); // account menu > Coloured stat labels
  const glass = !!theme.argus?.glass;
  return (
    <Box
      sx={{
        // two per row on a phone, one row on a wide screen
        flex: {
          xs: dense ? "1 1 calc(33.3% - 6px)" : "1 1 calc(50% - 8px)",
          sm: dense ? "1 1 110px" : "1 1 150px",
        },
        minWidth: 0,
        p: { xs: dense ? "6px 8px" : "10px 12px", sm: "14px 18px" },
        ...PANEL,
        ...(colorLabels
          ? {
              backgroundImage: `linear-gradient(135deg, ${alpha(main, 0.16)} 0%, ${alpha(main, 0.04)} 55%, transparent 100%)`,
            }
          : {}),
        borderRadius: glass ? "14px" : "6px",
        borderLeft: `4px solid ${main}`,
        position: "relative",
        transition:
          "transform .18s ease, box-shadow .25s ease, background-color .25s ease, opacity .25s ease",
        ...(onClick
          ? {
              cursor: "pointer",
              userSelect: "none",
              "&:hover": { transform: "translateY(-2px)" },
              "&:focus-visible": {
                outline: `2px solid ${main}`,
                outlineOffset: 2,
              },
            }
          : {}),
        ...(active
          ? {
              transform: "translateY(-2px)",
              backgroundImage: `linear-gradient(135deg, ${alpha(main, 0.34)} 0%, ${alpha(main, 0.12)} 60%, ${alpha(main, 0.06)} 100%)`,
              animation: `${pulse(main)} 2.4s ease-in-out infinite`,
              "@media (prefers-reduced-motion: reduce)": {
                animation: "none",
                boxShadow: `0 0 0 2px ${main}, 0 0 18px ${alpha(main, 0.55)}`,
              },
            }
          : {}),
      }}
      {...(onClick
        ? {
            role: "button",
            tabIndex: 0,
            "aria-pressed": active,
            title: active
              ? "Showing these - click to show all"
              : `Show only ${label}`,
            onClick,
            onKeyDown: (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            },
          }
        : {})}
    >
      <Typography
        variant="h3"
        sx={{
          fontWeight: "bold",
          color: colors.grey[100],
          lineHeight: 1.2,
          ...(dense ? { fontSize: { xs: 18, sm: undefined } } : {}),
        }}
      >
        {value}
      </Typography>
      {!colorLabels ? (
        <Typography
          sx={{
            color: colors.grey[300],
            fontSize: { xs: dense ? 11 : 13, sm: 14 },
            overflowWrap: "anywhere",
            lineHeight: dense ? 1.2 : undefined,
          }}
        >
          {label}
        </Typography>
      ) : (
        <Chip
          size="small"
          label={label}
          variant={filled ? "filled" : "outlined"}
          sx={{
            mt: dense ? { xs: 0.25, sm: 0.75 } : 0.75,
            maxWidth: "100%",
            height: "auto",
            minHeight: 22,
            fontWeight: 600,
            fontSize: { xs: dense ? 10 : 11, sm: 12 },
            letterSpacing: 0.2,
            "& .MuiChip-label": { whiteSpace: "normal", py: "2px" },
            ...(filled
              ? {
                  backgroundColor: main,
                  color: theme.palette.getContrastText(main),
                }
              : {
                  borderColor: main,
                  color: main,
                  backgroundColor: alpha(main, 0.08),
                }),
          }}
        />
      )}
      {hint && (
        <Typography
          variant="caption"
          component="div"
          sx={{ color: colors.grey[400], mt: 0.5 }}
        >
          {hint}
        </Typography>
      )}
    </Box>
  );
};

export default StatBox;
