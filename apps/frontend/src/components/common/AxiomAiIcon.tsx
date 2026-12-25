import React from "react";

export interface AxiomAiIconProps {
  size?: number;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}

/**
 * Axiom AI brand mascot icon — circular ring in currentColor with a dark
 * interior, two bright white dot eyes, friendly curved smile, and a single
 * subtle 4-point crown jewel at top center (replacing Gemini's 3-star cluster).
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
    {/* Dark inner face so white eyes stay crisp in both Light & Dark themes */}
    <circle cx="12" cy="13" r="8.2" fill="#171821" />
    {/* Outer brand-accent ring */}
    <circle cx="12" cy="13" r="8.2" stroke="currentColor" strokeWidth="2.1" />
    {/* Two crisp white eyes */}
    <circle cx="9.2" cy="12.2" r="1.45" fill="#FFFFFF" />
    <circle cx="14.8" cy="12.2" r="1.45" fill="#FFFFFF" />
    {/* Friendly smile arc */}
    <path
      d="M9.4 15.6C10.2 16.5 11.05 16.95 12 16.95C12.95 16.95 13.8 16.5 14.6 15.6"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    {/* Single crown 4-point jewel sitting on top of the ring */}
    <path
      d="M12 1.2L13.15 3.65L15.6 4.8L13.15 5.95L12 8.4L10.85 5.95L8.4 4.8L10.85 3.65L12 1.2Z"
      fill="currentColor"
    />
  </svg>
);

export default AxiomAiIcon;
