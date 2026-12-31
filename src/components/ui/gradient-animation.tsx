import type { HTMLAttributes } from "react";
import "./gradient-animation.css";

type GradientAnimationProps = HTMLAttributes<HTMLDivElement>;

export function GradientAnimation({
  className = "",
  ...props
}: GradientAnimationProps) {
  return (
    <div
      aria-hidden="true"
      className={`gradient-animation ${className}`.trim()}
      {...props}
    >
      <span className="gradient-animation__orb gradient-animation__orb--blue" />
      <span className="gradient-animation__orb gradient-animation__orb--violet" />
      <span className="gradient-animation__orb gradient-animation__orb--cyan" />
      <span className="gradient-animation__veil" />
    </div>
  );
}

export default GradientAnimation;
