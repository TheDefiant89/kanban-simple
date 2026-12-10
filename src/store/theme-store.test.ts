import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  THEMES,
  THEME_COLORS,
  applyTheme,
  resolveTheme,
  useThemeStore,
  type Theme,
} from "@/store/theme-store";

// zustand's persist only attaches when window.localStorage exists at import
// time, and the suite runs in node, so give it a Map-backed one first.
const storage = vi.hoisted(() => {
  const map = new Map<string, string>();
  Object.assign(globalThis, {
    window: {
      localStorage: {
        getItem: (key: string) => map.get(key) ?? null,
        setItem: (key: string, value: string) => void map.set(key, value),
        removeItem: (key: string) => void map.delete(key),
      },
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    },
  });
  return map;
});

describe("resolveTheme", () => {
  const cases: [Theme, boolean, string][] = [
    ["light", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["dark", true, "dark"],
    ["midnight", false, "midnight"],
    ["midnight", true, "midnight"],
    ["mono", false, "mono"],
    ["mono", true, "mono"],
    ["system", false, "light"],
    ["system", true, "dark"],
  ];

  it.each(cases)("%s with prefersDark=%s resolves to %s", (theme, prefersDark, expected) => {
    expect(resolveTheme(theme, prefersDark)).toBe(expected);
  });

  it("covers every theme", () => {
    expect(new Set(cases.map(([theme]) => theme))).toEqual(new Set(THEMES));
  });
});

/** Just enough DOM for applyTheme, since the suite runs in node. */
function fakeDom(prefersDark = false) {
  const classes = new Set<string>();
  const root = {
    dataset: {} as Record<string, string | undefined>,
    classList: {
      contains: (c: string) => classes.has(c),
      toggle: (c: string, force: boolean) => (force ? classes.add(c) : classes.delete(c), force),
    },
  };
  const meta = { content: "", setAttribute: (_: string, v: string) => (meta.content = v) };
  vi.stubGlobal("document", {
    documentElement: root,
    getElementById: (id: string) => (id === "theme-color" ? meta : null),
  });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: prefersDark }) });
  return { root, meta };
}

describe("applyTheme", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["light", false, undefined],
    ["dark", true, undefined],
    ["midnight", true, "midnight"],
    ["mono", false, "mono"],
  ] as const)("%s sets dark=%s and data-theme=%s", (theme, dark, dataTheme) => {
    const { root, meta } = fakeDom();
    root.dataset.theme = "stale";
    applyTheme(theme);
    expect(root.classList.contains("dark")).toBe(dark);
    expect(root.dataset.theme).toBe(dataTheme);
    expect(meta.content).toBe(THEME_COLORS[theme]);
  });

  it("follows the OS for system", () => {
    const dark = fakeDom(true);
    applyTheme("system");
    expect(dark.root.classList.contains("dark")).toBe(true);
    expect(dark.meta.content).toBe(THEME_COLORS.dark);

    const light = fakeDom(false);
    applyTheme("system");
    expect(light.root.classList.contains("dark")).toBe(false);
    expect(light.root.dataset.theme).toBeUndefined();
    expect(light.meta.content).toBe(THEME_COLORS.light);
  });
});

describe("rehydration", () => {
  beforeEach(() => {
    storage.clear();
    fakeDom();
  });
  afterEach(() => vi.unstubAllGlobals());

  const hydrateWith = async (theme: unknown) => {
    storage.set("kanban-theme", JSON.stringify({ state: { theme }, version: 0 }));
    await useThemeStore.persist.rehydrate();
    return useThemeStore.getState().theme;
  };

  it("keeps a known stored theme", async () => {
    expect(await hydrateWith("midnight")).toBe("midnight");
    expect(await hydrateWith("light")).toBe("light");
  });

  it("falls back to dark for an unknown stored value", async () => {
    expect(await hydrateWith("solarized")).toBe("dark");
    expect(await hydrateWith(42)).toBe("dark");
  });
});
