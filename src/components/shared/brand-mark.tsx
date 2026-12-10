import { cn } from "@/lib/utils";

/**
 * The Kanban. Simple. mark: a rounded tile holding three columns that get
 * shorter left to right, the last one just a dot (the wordmark's full stop).
 * Colours come from the --mark-* tokens, so it renders the right variant for
 * whichever theme it sits in (see globals.css).
 */
export function BrandMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden
      focusable="false"
      className={cn("brand-mark shrink-0", className)}
    >
      <rect
        x="0.5"
        y="0.5"
        width="63"
        height="63"
        rx="18.5"
        style={{ fill: "var(--mark-tile)", stroke: "var(--mark-tile-stroke)" }}
      />
      <rect x="10" y="14" width="10" height="36" rx="5" style={{ fill: "var(--mark-ink)" }} />
      <rect
        x="27"
        y="14"
        width="10"
        height="24"
        rx="5"
        style={{ fill: "var(--mark-ink)", opacity: "var(--mark-ink-2)" }}
      />
      <circle
        cx="49"
        cy="19"
        r="5"
        style={{ fill: "var(--mark-ink)", opacity: "var(--mark-ink-3)" }}
      />
    </svg>
  );
}
