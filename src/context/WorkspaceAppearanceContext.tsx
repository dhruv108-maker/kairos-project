import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@/context/shadcntheme/ThemeContext";
import { useAuth } from "@/context/auth/AuthContext";
import { apiRequest } from "@/api/kairos-client";
import { applyWorkspaceAppearance } from "./workspaceAppearanceEngine.js";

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
    const value = JSON.parse(saved) as Partial<WorkspaceAppearance> & { theme_mode?: string };
    const legacyAccent: Record<string, WorkspaceAccent> = {
      teal: "emerald", green: "emerald", blue: "cobalt", rose: "coral",
    };
    const legacyFont: Record<string, WorkspaceFontSize> = {
      small: "compact", xlarge: "large",
    };
    const theme = value.theme ?? value.theme_mode;
    const accent = value.accent_color as string | undefined;
    const font = value.font_size as string | undefined;
    return {
      theme: theme === "dark" || theme === "system" ? theme : "light",
      wallpaper: value.wallpaper === "alpine-dawn-dusk" || value.wallpaper === "minimal-studio-mesh" ? value.wallpaper : "botanical-mist",
      font_size: font && ["compact", "default", "comfortable", "large"].includes(font) ? (legacyFont[font] ?? font as WorkspaceFontSize) : "default",
      ui_zoom: typeof value.ui_zoom === "number" ? Math.min(120, Math.max(85, value.ui_zoom)) : 100,
      accent_color: accent && ["emerald", "cobalt", "amber", "violet", "coral"].includes(accent) ? accent as WorkspaceAccent : legacyAccent[accent ?? ""] ?? "emerald",
      glass_frost: value.glass_frost === "airy-clear" || value.glass_frost === "high-contrast" ? value.glass_frost : "balanced-milky",
      reduce_motion: Boolean(value.reduce_motion),
    };
  } catch {
    return DEFAULT_WORKSPACE_APPEARANCE;
  }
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
  const appearanceRef = useRef(appearance);

  const replaceAppearance = useCallback((next: WorkspaceAppearance) => {
    const safe = { ...DEFAULT_WORKSPACE_APPEARANCE, ...next, ui_zoom: Math.min(120, Math.max(85, next.ui_zoom)) };
    appearanceRef.current = safe;
    setAppearanceState(safe);
    applyWorkspaceAppearance(safe);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(safe)); } catch { /* Browser storage can be disabled. */ }
    setTheme(safe.theme);
  }, [setTheme]);

  const setAppearance = useCallback((patch: Partial<WorkspaceAppearance>) => {
    const next = { ...appearanceRef.current, ...patch };
    appearanceRef.current = next;
    setAppearanceState(next);
    applyWorkspaceAppearance(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* Browser storage can be disabled. */ }
    setTheme(next.theme);
  }, [setTheme]);

  const resetAppearance = useCallback(() => replaceAppearance(DEFAULT_WORKSPACE_APPEARANCE), [replaceAppearance]);

  useEffect(() => {
    const accountId = account?.id;
    if (!accountId) return;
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
