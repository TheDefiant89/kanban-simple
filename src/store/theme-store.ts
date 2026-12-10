import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "light" | "dark" | "midnight" | "mono" | "system";
export type ResolvedTheme = Exclude<Theme, "system">;

export const THEMES: readonly Theme[] = ["light", "dark", "midnight", "mono", "system"];

/** Browser chrome colour (`<meta name="theme-color">`) for each theme. */
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#f8f9fb",
  dark: "#17181c",
  midnight: "#0f1014",
  mono: "#ffffff",
};

const DEFAULT_THEME: Theme = "dark";

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/** "system" follows the OS between light and dark (Neon); the rest are fixed. */
export function resolveTheme(theme: Theme, prefersDark: boolean): ResolvedTheme {
  if (theme === "system") return prefersDark ? "dark" : "light";
  return theme;
}

function prefersDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Keep in sync with the pre-paint bootstrap script in index.html (and update
 * its CSP hash when that script changes).
 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const resolved = resolveTheme(theme, prefersDark());
  // Midnight keeps .dark so every `dark:` variant still applies; Mono is a
  // light theme.
  root.classList.toggle("dark", resolved === "dark" || resolved === "midnight");
  if (resolved === "midnight" || resolved === "mono") root.dataset.theme = resolved;
  else delete root.dataset.theme;
  document.getElementById("theme-color")?.setAttribute("content", THEME_COLORS[resolved]);
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      // Redesign ships Dark (Neon) as the default.
      theme: DEFAULT_THEME,
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
    }),
    {
      name: "kanban-theme",
      // An unknown stored value (e.g. from a newer build) falls back to dark.
      merge: (persisted, current) => {
        const stored = (persisted as Partial<ThemeState> | undefined)?.theme;
        return { ...current, theme: isTheme(stored) ? stored : DEFAULT_THEME };
      },
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.theme);
      },
    }
  )
);

if (typeof window !== "undefined") {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (useThemeStore.getState().theme === "system") applyTheme("system");
  });
}
