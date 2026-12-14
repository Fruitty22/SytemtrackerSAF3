import { Chip } from "@mui/material";

export const CATEGORY_COLOR = {
  DUTY: "info",
  DETAIL: "warning",
  ICT: "secondary",
  WORKSHOP: "error",
};

export const KeyStateChip = ({ state }) => (
  <Chip
    size="small"
    label={state === "out" ? "KEY OUT" : "KEY IN"}
    color={state === "out" ? "warning" : "success"}
    variant={state === "out" ? "filled" : "outlined"}
  />
);

export const CategoryChip = ({ category }) =>
  category ? (
    <Chip
      size="small"
      label={category}
      color={CATEGORY_COLOR[category] ?? "default"}
    />
  ) : null;
