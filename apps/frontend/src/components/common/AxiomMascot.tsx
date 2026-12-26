import React from "react";

export interface AxiomMascotProps {
  size?: number;
  thinking?: boolean;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}

/**
 * Terracotta geometric Axiom mascot — flat architectural emblem built from the
 * notched-"A" mark and semantic --c-* tokens. Static by default; applies a
 * single subtle opacity breath on the Terracotta core only while thinking.
 */
export const AxiomMascot: React.FC<AxiomMascotProps> = ({
  size = 32,
  thinking = false,
  className = "",
  "aria-hidden": ariaHidden = true,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`shrink-0 ${thinking ? "axiom-mascot-thinking" : ""} ${className}`}
    aria-hidden={ariaHidden}
    focusable="false"
  >
    {/* Flat warm-neutral architectural tile */}
    <rect
      x="1"
      y="1"
      width="34"
      height="34"
      rx="8"
      fill="rgb(var(--c-surface-container-high))"
      stroke="rgb(var(--c-outline-subtle))"
      strokeWidth="1.25"
    />
    {/* Outer notched-A silhouette */}
    <path
      d="M18 7.5L9.5 27.5H13.4L18 16.5L22.6 27.5H26.5L18 7.5Z"
      fill="rgb(var(--c-on-surface))"
    />
    {/* Subtle terracotta crossbar + apex core (pulses gently only when thinking) */}
    <path
      className="axiom-mascot-core"
      d="M14.3 21.8H21.7L20.4 24.6H15.6L14.3 21.8Z"
      fill="rgb(var(--c-primary))"
    />
    <polygon
      className="axiom-mascot-core"
      points="18,12.2 20,16.4 18,18.2 16,16.4"
      fill="rgb(var(--c-primary))"
    />
  </svg>
);

export default AxiomMascot;
