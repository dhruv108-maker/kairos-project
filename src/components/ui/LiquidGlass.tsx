import type { HTMLAttributes, ReactNode } from "react";

type GlassSurfaceProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "article" | "section" | "nav";
  children: ReactNode;
};

export function LiquidGlassCard({ as: Element = "div", className = "", children, ...props }: GlassSurfaceProps) {
  return <Element className={["liquid-glass-card", className].filter(Boolean).join(" ")} {...props}>{children}</Element>;
}

export function LiquidGlassHighlight({ as: Element = "div", className = "", children, ...props }: GlassSurfaceProps) {
  return <Element className={["liquid-glass-highlight", className].filter(Boolean).join(" ")} {...props}>{children}</Element>;
}
