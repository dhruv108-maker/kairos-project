const accents = {
  emerald: ["#047857", "rgba(16,185,129,.13)", "rgba(5,150,105,.38)"],
  cobalt: ["#2563EB", "rgba(59,130,246,.13)", "rgba(37,99,235,.38)"],
  amber: ["#B45309", "rgba(245,158,11,.15)", "rgba(217,119,6,.4)"],
  violet: ["#7C3AED", "rgba(139,92,246,.14)", "rgba(124,58,237,.38)"],
  coral: ["#E11D48", "rgba(244,63,94,.13)", "rgba(225,29,72,.38)"],
};

export function applyWorkspaceAppearance(appearance) {
  const root = document.documentElement;
  const isDark = appearance.theme === "dark" ||
    (appearance.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const accent = accents[appearance.accent_color] || accents.emerald;
  const darkWallpapers = {
    "misty-pine-ridge": 'url("https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2400&q=85")',
    "nocturnal-alpine-lake": 'url("https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=2400&q=85")',
    "twilight-valley": 'url("https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=2400&q=85")',
  };
  const darkWallpaper = darkWallpapers[appearance.wallpaper] ||
    'url("https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2400&q=85")';
  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.kairosThemeMode = appearance.theme;
  root.dataset.kairosWallpaper = appearance.wallpaper;
  root.dataset.kairosFontSize = appearance.font_size;
  root.dataset.kairosAccent = appearance.accent_color;
  root.dataset.kairosGlassFrost = appearance.glass_frost;
  root.dataset.kairosReduceMotion = String(Boolean(appearance.reduce_motion));
  const litePerformance = appearance.glass_performance === "lite" || (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-transparency: reduce)").matches);
  root.dataset.glassPerf = litePerformance ? "lite" : "standard";
  root.style.fontSize = ({ compact: "14px", default: "16px", comfortable: "17.5px", large: "19px" })[appearance.font_size] || "16px";
  root.style.zoom = String(Math.min(120, Math.max(85, Number(appearance.ui_zoom) || 100)) / 100);
  root.style.setProperty("--kairos-ui-zoom", String(Math.min(120, Math.max(85, Number(appearance.ui_zoom) || 100)) / 100));
  root.style.setProperty("--accent-primary", accent[0]);
  root.style.setProperty("--accent-soft", accent[1]);
  root.style.setProperty("--accent-border", accent[2]);
  root.style.setProperty("--accent-contrast", "#FFFFFF");
  root.style.setProperty("--primary", accent[0]);
  root.style.setProperty("--primary-foreground", "#FFFFFF");
  root.style.setProperty("--ring", accent[0]);
  root.style.setProperty("--sidebar-primary", accent[0]);
  root.style.setProperty("--kairos-glass-opacity", appearance.glass_frost === "airy-clear" ? ".32" : ".56");
  root.style.setProperty("--kairos-glass-blur", "14px");
  root.classList.toggle("dark", isDark);
  root.classList.toggle("light", !isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
  root.style.setProperty("--kairos-glass-performance", litePerformance ? "lite" : "standard");
  root.style.setProperty("--kairos-dark-wallpaper-image", darkWallpaper);
  root.style.setProperty("--text-primary", isDark ? "#FFFFFF" : "#0F172A");
  root.style.setProperty("--text-secondary", isDark ? "rgba(255,255,255,0.78)" : "rgba(15,23,42,0.78)");
  root.style.setProperty("--text-muted", isDark ? "rgba(255,255,255,0.56)" : "rgba(15,23,42,0.56)");
  root.style.setProperty("--glass-card-bg", isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.62)");
  root.style.setProperty("--glass-highlight-bg", isDark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.9)");

}
