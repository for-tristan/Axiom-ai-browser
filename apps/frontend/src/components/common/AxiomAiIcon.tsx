import React from "react";

export interface AxiomAiIconProps {
  size?: number;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}

/**
 * Axiom geometric notched-"A" brand mark — minimal architectural silhouette
 * aligned with the Terracotta identity. Renders crisply in currentColor across
 * both Light and Dark themes.
 */
export const AxiomAiIcon: React.FC<AxiomAiIconProps> = ({
  size = 16,
  className = "",
  "aria-hidden": ariaHidden = true,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden={ariaHidden}
    focusable="false"
  >
    {/* Left architectural leg */}
    <path
      d="M12 2.5L3.2 21H7.1L12 10.3L14.4 15.6H10.6L9.1 18.6H15.8L16.9 21H20.8L12 2.5Z"
      fill="currentColor"
    />
    {/* Crisp diagonal notch cut on the apex */}
    <path
      d="M11.15 7.4L12 5.4L13.15 8L12 9.1L11.15 7.4Z"
      fill="rgb(var(--c-surface))"
      fillOpacity="0.35"
    />
  </svg>
);

export default AxiomAiIcon;
