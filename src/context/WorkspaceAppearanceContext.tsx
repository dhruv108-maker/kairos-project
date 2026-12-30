import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useTheme } from "@/context/shadcntheme/ThemeContext";
import { useAuth } from "@/context/auth/AuthContext";
import { apiRequest } from "@/api/kairos-client";

export type WorkspaceTheme = "light" | "dark" | "system";
export type WorkspaceWallpaper = "botanical-mist" | "alpine-dawn-dusk" | "minimal-studio-mesh";
export type WorkspaceFontSize = "compact" | "default" | "comfortable" | "large";
export type WorkspaceAccent = "emerald" | "cobalt" | "amber" | "violet" | "coral";
export type WorkspaceGlassFrost = "airy-clear" | "balanced-milky" | "high-contrast";

export type WorkspaceAppearance = {
  theme: WorkspaceTheme;
  wallpaper: WorkspaceWallpaper;
  font_size: WorkspaceFontSize;
  ui_zoom: number;
  accent_color: WorkspaceAccent;
  glass_frost: WorkspaceGlassFrost;
  reduce_motion: boolean;
};

export const DEFAULT_WORKSPACE_APPEARANCE: WorkspaceAppearance = {
  theme: "light",
  wallpaper: "botanical-mist",
  font_size: "default",
  ui_zoom: 100,
  accent_color: "emerald",
  glass_frost: "balanced-milky",
  reduce_motion: false,
};

const STORAGE_KEY = "kairos.workspace-appearance.v1";
const accentTokens: Record<WorkspaceAccent, { primary: string; soft: string; border: string; contrast: string }> = {
  emerald: { primary: "#047857", soft: "rgba(16,185,129,.13)", border: "rgba(5,150,105,.38)", contrast: "#FFFFFF" },
  cobalt: { primary: "#2563EB", soft: "rgba(59,130,246,.13)", border: "rgba(37,99,235,.38)", contrast: "#FFFFFF" },
  amber: { primary: "#B45309", soft: "rgba(245,158,11,.15)", border: "rgba(217,119,6,.4)", contrast: "#FFFFFF" },
  violet: { primary: "#7C3AED", soft: "rgba(139,92,246,.14)", border: "rgba(124,58,237,.38)", contrast: "#FFFFFF" },
  coral: { primary: "#E11D48", soft: "rgba(244,63,94,.13)", border: "rgba(225,29,72,.38)", contrast: "#FFFFFF" },
};

export function readWorkspaceAppearance(): WorkspaceAppearance {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem("kairos.preferences.cache");
    if (!saved) return DEFAULT_WORKSPACE_APPEARANCE;
    const value = JSON.parse(saved) as Partial<WorkspaceAppearance>;
    return {
      ...DEFAULT_WORKSPACE_APPEARANCE,
      ...value,
      ui_zoom: typeof value.ui_zoom === "number" ? Math.min(120, Math.max(85, value.ui_zoom)) : 100,
    };
  } catch {
    return DEFAULT_WORKSPACE_APPEARANCE;
  }
}

export function applyWorkspaceAppearance(appearance: WorkspaceAppearance): void {
  const root = document.documentElement;
  const isDark = appearance.theme === "dark" ||
    (appearance.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const accent = accentTokens[appearance.accent_color] ?? accentTokens.emerald;
  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.kairosThemeMode = appearance.theme;
  root.dataset.kairosWallpaper = appearance.wallpaper;
  root.dataset.kairosFontSize = appearance.font_size;
  root.dataset.kairosAccent = appearance.accent_color;
  root.dataset.kairosGlassFrost = appearance.glass_frost;
  root.dataset.kairosReduceMotion = String(appearance.reduce_motion);
  root.style.fontSize = ({ compact: "14px", default: "16px", comfortable: "17.5px", large: "19px" } as const)[appearance.font_size];
  root.style.zoom = String(appearance.ui_zoom / 100);
  root.style.setProperty("--kairos-ui-zoom", String(appearance.ui_zoom / 100));
  root.style.setProperty("--accent-primary", accent.primary);
  root.style.setProperty("--accent-soft", accent.soft);
  root.style.setProperty("--accent-border", accent.border);
  root.style.setProperty("--accent-contrast", accent.contrast);
  root.style.setProperty("--primary", accent.primary);
  root.style.setProperty("--primary-foreground", accent.contrast);
  root.style.setProperty("--ring", accent.primary);
  root.style.setProperty("--sidebar-primary", accent.primary);
  root.style.setProperty("--kairos-glass-opacity", appearance.glass_frost === "airy-clear" ? ".32" : appearance.glass_frost === "high-contrast" ? ".88" : ".56");
  root.style.setProperty("--kairos-glass-blur", appearance.glass_frost === "airy-clear" ? "18px" : appearance.glass_frost === "high-contrast" ? "40px" : "30px");
  root.classList.toggle("dark", isDark);
  root.classList.toggle("light", !isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
}

type WorkspaceAppearanceContextValue = {
  appearance: WorkspaceAppearance;
  setAppearance: (patch: Partial<WorkspaceAppearance>) => void;
  replaceAppearance: (next: WorkspaceAppearance) => void;
  resetAppearance: () => void;
};

const WorkspaceAppearanceContext = createContext<WorkspaceAppearanceContextValue | null>(null);

export function WorkspaceAppearanceProvider({ children }: { children: React.ReactNode }) {
  const { setTheme } = useTheme();
  const { account } = useAuth();
  const [appearance, setAppearanceState] = useState<WorkspaceAppearance>(readWorkspaceAppearance);

  const replaceAppearance = useCallback((next: WorkspaceAppearance) => {
    const safe = { ...DEFAULT_WORKSPACE_APPEARANCE, ...next, ui_zoom: Math.min(120, Math.max(85, next.ui_zoom)) };
    setAppearanceState(safe);
    applyWorkspaceAppearance(safe);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(safe)); } catch { /* Browser storage can be disabled. */ }
    setTheme(safe.theme);
  }, [setTheme]);

  const setAppearance = useCallback((patch: Partial<WorkspaceAppearance>) => {
    setAppearanceState(current => {
      const next = { ...current, ...patch };
      applyWorkspaceAppearance(next);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* Browser storage can be disabled. */ }
      setTheme(next.theme);
      return next;
    });
  }, [setTheme]);

  const resetAppearance = useCallback(() => replaceAppearance(DEFAULT_WORKSPACE_APPEARANCE), [replaceAppearance]);

  useEffect(() => {
    if (!account) return;
    let active = true;
    apiRequest<{ preferences: Partial<WorkspaceAppearance> }>("/settings/me")
      .then(result => {
        if (active && result.preferences) replaceAppearance({ ...readWorkspaceAppearance(), ...result.preferences });
      })
      .catch(() => {
        // Local appearance remains available when the account preferences service is offline.
      });
    return () => { active = false; };
  }, [account?.id, replaceAppearance]);

  useEffect(() => {
    applyWorkspaceAppearance(appearance);
    if (appearance.theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => applyWorkspaceAppearance(appearance);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [appearance]);

  const value = useMemo(() => ({ appearance, setAppearance, replaceAppearance, resetAppearance }), [appearance, setAppearance, replaceAppearance, resetAppearance]);
  return <WorkspaceAppearanceContext.Provider value={value}>{children}</WorkspaceAppearanceContext.Provider>;
}

export function useWorkspaceAppearance(): WorkspaceAppearanceContextValue {
  const value = useContext(WorkspaceAppearanceContext);
  if (!value) throw new Error("useWorkspaceAppearance must be used inside WorkspaceAppearanceProvider");
  return value;
}
