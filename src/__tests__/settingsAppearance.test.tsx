type Appearance = {
  theme: "light" | "dark" | "system";
  wallpaper: "botanical-mist" | "alpine-dawn-dusk" | "minimal-studio-mesh" | "misty-pine-ridge" | "nocturnal-alpine-lake" | "twilight-valley";
  font_size: "compact" | "default" | "comfortable" | "large";
  ui_zoom: number;
  accent_color: "emerald" | "cobalt" | "amber" | "violet" | "coral";
  glass_frost: "airy-clear" | "balanced-milky" | "high-contrast";
  glass_performance: "standard" | "lite";
  reduce_motion: boolean;
};
type ApplyAppearance = (appearance: Appearance) => void;

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(message + ": expected " + String(expected) + ", received " + String(actual));
}

export function runSettingsAppearanceTests(applyWorkspaceAppearance: ApplyAppearance): number {
  let passed = 0;
  const properties = new Map<string, string>();
  const classes = new Set<string>();
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      fontSize: "",
      zoom: "",
      colorScheme: "",
      setProperty: (key: string, value: string) => properties.set(key, value),
      getPropertyValue: (key: string) => properties.get(key) ?? "",
    },
    classList: {
      toggle: (key: string, enabled: boolean) => enabled ? classes.add(key) : classes.delete(key),
      contains: (key: string) => classes.has(key),
    },
  };
  Object.assign(globalThis, {
    document: { documentElement: root },
    window: { matchMedia: () => ({ matches: false }) },
  });
  const base: Appearance = {
    theme: "light", wallpaper: "botanical-mist", font_size: "default", ui_zoom: 100,
    accent_color: "emerald", glass_frost: "balanced-milky", glass_performance: "standard", reduce_motion: false,
  };

  applyWorkspaceAppearance({ ...base, theme: "dark" });
  assertEqual(root.dataset.theme, "dark", "Dark Theme sets data-theme");
  assertEqual(classes.has("dark"), true, "Dark Theme toggles the dark root class");
  assertEqual(properties.get("--kairos-dark-wallpaper-image"), 'url("https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2400&q=85")', "Dark Theme sets a dark natural landscape wallpaper");
  assertEqual(properties.get("--glass-card-bg"), "rgba(255,255,255,0.08)", "Dark Theme keeps glass cards transparent");
  assertEqual(properties.get("--text-primary"), "#FFFFFF", "Dark Theme uses crisp white primary text");
  assertEqual(properties.get("--text-secondary"), "rgba(255,255,255,0.78)", "Dark Theme sets secondary text contrast");
  assertEqual(root.dataset.glassPerf, "standard", "Standard glass performance mode is applied");
  passed += 1;

  applyWorkspaceAppearance({ ...base, theme: "dark", glass_performance: "lite" });
  assertEqual(root.dataset.glassPerf, "lite", "Ultra-Light glass performance mode is applied");
  passed += 1;

  applyWorkspaceAppearance({ ...base, theme: "dark", wallpaper: "misty-pine-ridge" });
  assertEqual(properties.get("--kairos-dark-wallpaper-image"), 'url("https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2400&q=85")', "Dark wallpaper preset switches Layer 0 only");
  assertEqual(properties.get("--glass-card-bg"), "rgba(255,255,255,0.08)", "Wallpaper switching preserves transparent glass");
  passed += 1;

  applyWorkspaceAppearance({ ...base, theme: "light" });
  assertEqual(root.dataset.theme, "light", "Light Theme restores daylight mode");
  assertEqual(properties.get("--text-primary"), "#0F172A", "Light Theme restores dark primary ink");
  passed += 1;

  applyWorkspaceAppearance({ ...base, font_size: "comfortable" });
  assertEqual(root.style.fontSize, "17.5px", "Font Size updates root typography scale");
  passed += 1;

  applyWorkspaceAppearance({ ...base, ui_zoom: 110 });
  assertEqual(root.style.zoom, "1.1", "UI Zoom updates root zoom");
  assertEqual(root.style.getPropertyValue("--kairos-ui-zoom"), "1.1", "UI Zoom publishes the CSS token");
  passed += 1;

  applyWorkspaceAppearance({ ...base, accent_color: "violet" });
  assertEqual(root.style.getPropertyValue("--accent-primary"), "#7C3AED", "Accent updates the primary token");
  assertEqual(root.dataset.kairosAccent, "violet", "Accent updates the root data attribute");
  passed += 1;

  return passed;
}
