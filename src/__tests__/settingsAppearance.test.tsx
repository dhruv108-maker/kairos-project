import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const engineUrl = pathToFileURL(resolve(process.cwd(), "src/context/workspaceAppearanceEngine.js")).href;
const { applyWorkspaceAppearance } = await import(engineUrl);

function mockDocument() {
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
  return root;
}

test("Dark Theme immediately updates the root theme and glass tokens", () => {
  const root = mockDocument();
  applyWorkspaceAppearance({
    theme: "dark", wallpaper: "botanical-mist", font_size: "default", ui_zoom: 100,
    accent_color: "emerald", glass_frost: "balanced-milky", reduce_motion: false,
  });
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.classList.contains("dark"), true);
  assert.equal(root.style.colorScheme, "dark");
});

test("Font Size immediately updates root rem scaling", () => {
  const root = mockDocument();
  applyWorkspaceAppearance({
    theme: "light", wallpaper: "botanical-mist", font_size: "comfortable", ui_zoom: 100,
    accent_color: "emerald", glass_frost: "balanced-milky", reduce_motion: false,
  });
  assert.equal(root.dataset.kairosFontSize, "comfortable");
  assert.equal(root.style.fontSize, "17.5px");
});

test("UI Zoom immediately applies bounded root zoom", () => {
  const root = mockDocument();
  applyWorkspaceAppearance({
    theme: "light", wallpaper: "botanical-mist", font_size: "default", ui_zoom: 110,
    accent_color: "emerald", glass_frost: "balanced-milky", reduce_motion: false,
  });
  assert.equal(root.style.zoom, "1.1");
  assert.equal(root.style.getPropertyValue("--kairos-ui-zoom"), "1.1");
});

test("Accent immediately updates semantic CSS variables", () => {
  const root = mockDocument();
  applyWorkspaceAppearance({
    theme: "light", wallpaper: "botanical-mist", font_size: "default", ui_zoom: 100,
    accent_color: "violet", glass_frost: "balanced-milky", reduce_motion: false,
  });
  assert.equal(root.dataset.kairosAccent, "violet");
  assert.equal(root.style.getPropertyValue("--accent-primary"), "#7C3AED");
  assert.equal(root.style.getPropertyValue("--accent-contrast"), "#FFFFFF");
});

test("appearance is cached for instant hydration and retained across provider renders", () => {
  const context = readFileSync(resolve(process.cwd(), "src/context/WorkspaceAppearanceContext.tsx"), "utf8");
  const bootstrap = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  assert.match(context, /localStorage\.setItem\(STORAGE_KEY, JSON\.stringify\(safe\)\)/);
  assert.match(context, /localStorage\.setItem\(STORAGE_KEY, JSON\.stringify\(next\)\)/);
  assert.match(bootstrap, /kairos\.workspace-appearance\.v1/);
  assert.match(context, /setAppearanceState\(current =>/);
});
