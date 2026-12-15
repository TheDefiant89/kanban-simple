import type { LoadLevel } from "./workload";

export const LEVEL_LABELS: Record<LoadLevel, string> = {
  none: "Free",
  light: "Light",
  steady: "Steady",
  full: "Near capacity",
  over: "Over capacity",
};

/** Tint and bar colour per load level, from the theme tokens. */
export const LEVEL_STYLES: Record<LoadLevel, { tint: string; bar: string }> = {
  none: { tint: "transparent", bar: "transparent" },
  light: {
    tint: "color-mix(in oklch, var(--accent-solid) 6%, transparent)",
    bar: "color-mix(in oklch, var(--accent-solid) 55%, transparent)",
  },
  steady: {
    tint: "color-mix(in oklch, var(--accent-solid) 13%, transparent)",
    bar: "var(--accent-solid)",
  },
  full: {
    tint: "color-mix(in oklch, var(--warning) 16%, transparent)",
    bar: "var(--warning)",
  },
  over: {
    tint: "color-mix(in oklch, var(--destructive) 17%, transparent)",
    bar: "var(--destructive)",
  },
};

export function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(1);
}
