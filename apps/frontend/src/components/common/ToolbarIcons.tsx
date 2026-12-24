import React from "react";

export interface BookmarkRibbonIconProps {
  bookmarked: boolean;
  size?: number;
  className?: string;
}

/**
 * Rounded ribbon bookmark icon matching Axiom's toolbar geometry:
 * neutral thick-stroke outline when unbookmarked, solid golden filled
 * ribbon when bookmarked.
 */
export const BookmarkRibbonIcon: React.FC<BookmarkRibbonIconProps> = ({
  bookmarked,
  size = 16,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-bookmark-icon${bookmarked ? " is-bookmarked" : ""}${className ? ` ${className}` : ""}`}
  >
    <path
      d="M6.5 3.5h11a2 2 0 0 1 2 2v14.8c0 .9-1.05 1.4-1.75.82L12 16.4l-5.75 4.72c-.7.58-1.75.08-1.75-.82V5.5a2 2 0 0 1 2-2Z"
      fill={bookmarked ? "var(--c-bookmark-gold)" : "none"}
      stroke={bookmarked ? "var(--c-bookmark-gold)" : "currentColor"}
      strokeWidth={bookmarked ? "1.2" : "2.1"}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export interface DownloadsCircleIconProps {
  active?: boolean;
  size?: number;
  className?: string;
}

/**
 * Circular ring with bold centered downward arrow.
 * Separate ring and arrow layers enable spring slide and active download bounce.
 */
export const DownloadsCircleIcon: React.FC<DownloadsCircleIconProps> = ({
  active = false,
  size = 18,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-dl-icon${active ? " is-active-dl" : ""}${className ? ` ${className}` : ""}`}
  >
    <circle
      className="ax-dl-ring"
      cx="12"
      cy="12"
      r="9.5"
      stroke="currentColor"
      strokeWidth="2.1"
      fill="none"
    />
    <g className="ax-dl-arrow">
      <path
        d="M12 7.2v7.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M8.4 11.6L12 15.2l3.6-3.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
  </svg>
);

export interface HistoryClockIconProps {
  size?: number;
  className?: string;
}

/**
 * Geometric circular rewind-clock icon matching DownloadsCircleIcon stroke weight.
 * Outer rewind arc and hands are grouped separately for hover micro-animations.
 */
export const HistoryClockIcon: React.FC<HistoryClockIconProps> = ({
  size = 18,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-history-icon${className ? ` ${className}` : ""}`}
  >
    <g className="ax-history-arc">
      <path
        d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M3 3v5h5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
    <g className="ax-history-hands">
      <path
        d="M12 7.5v4.5l3 1.8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
  </svg>
);

export interface SplitViewIconProps {
  active?: boolean;
  size?: number;
  className?: string;
}

/**
 * Crisp rounded split-pane icon with two inner panes that breathe apart
 * slightly on hover and highlight with the primary accent when active.
 */
export const SplitViewIcon: React.FC<SplitViewIconProps> = ({
  active = false,
  size = 18,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-split-icon${active ? " is-active" : ""}${className ? ` ${className}` : ""}`}
  >
    <rect
      className="ax-split-left"
      x="3.5"
      y="4.5"
      width="7.2"
      height="15"
      rx="2"
      stroke={active ? "rgb(var(--c-primary))" : "currentColor"}
      strokeWidth="2"
      fill={active ? "color-mix(in srgb, rgb(var(--c-primary)) 22%, transparent)" : "none"}
    />
    <rect
      className="ax-split-right"
      x="13.3"
      y="4.5"
      width="7.2"
      height="15"
      rx="2"
      stroke={active ? "rgb(var(--c-primary))" : "currentColor"}
      strokeWidth="2"
      fill={active ? "color-mix(in srgb, rgb(var(--c-primary)) 22%, transparent)" : "none"}
    />
  </svg>
);

export interface ToolbarIconProps {
  size?: number;
  className?: string;
}

/**
 * Modern sweeping broom icon for "Clear Browsing Data" / "Clear history".
 * Broom handle and brush head pivot separately from subtle sweep streaks.
 */
export const ClearSweepIcon: React.FC<ToolbarIconProps> = ({
  size = 16,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-sweep-icon${className ? ` ${className}` : ""}`}
  >
    <g className="ax-sweep-broom">
      <path
        d="M18.5 4.2L12.6 10.6"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M9.7 9.4l4.9 4.5a1.1 1.1 0 0 1-.08 1.66l-3.72 3.1a1.5 1.5 0 0 1-1.97-.06l-3.4-3.1a1.5 1.5 0 0 1-.1-2.08l2.74-3.98a1.1 1.1 0 0 1 1.63-.04Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
    <g className="ax-sweep-sparks">
      <path
        d="M4.2 19.6h3.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M15.8 19.6h4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

/**
 * Clean geometric trash bin with a separately hinged lid for hover tilt.
 */
export const TrashBinIcon: React.FC<ToolbarIconProps> = ({
  size = 16,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-trash-icon${className ? ` ${className}` : ""}`}
  >
    <g className="ax-trash-lid">
      <path
        d="M4.5 7h15"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M9.2 7V5.2c0-.94.76-1.7 1.7-1.7h2.2c.94 0 1.7.76 1.7 1.7V7"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
    <g className="ax-trash-body">
      <path
        d="M6.8 7.5l.8 11.2a2 2 0 0 0 2 1.8h4.8a2 2 0 0 0 2-1.8l.8-11.2"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M10.2 11.2v5M13.8 11.2v5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

/**
 * Clean rounded house icon with a separate roof chevron for gentle bounce.
 */
export const HomeHouseIcon: React.FC<ToolbarIconProps> = ({
  size = 18,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-home-icon${className ? ` ${className}` : ""}`}
  >
    <path
      className="ax-home-roof"
      d="M3.8 11.2L12 4.2l8.2 7"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
    <g className="ax-home-body">
      <path
        d="M6.2 10.6v7.6a2 2 0 0 0 2 2h7.6a2 2 0 0 0 2-2v-7.6"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M10 20v-4.2a2 2 0 0 1 4 0V20"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  </svg>
);

/**
 * Sleek circular refresh loop matching HistoryClockIcon stroke geometry.
 */
export const ReloadLoopIcon: React.FC<ToolbarIconProps> = ({
  size = 18,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-reload-icon${className ? ` ${className}` : ""}`}
  >
    <g className="ax-reload-loop">
      <path
        d="M20.2 12a8.2 8.2 0 1 1-2.4-5.8L20.5 8.8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M20.5 4.2v4.6h-4.6"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
  </svg>
);

/**
 * Geometric privacy shield with an inner core check mark.
 */
export const ShieldPrivacyIcon: React.FC<ToolbarIconProps> = ({
  size = 16,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={`ax-shield-icon${className ? ` ${className}` : ""}`}
  >
    <path
      className="ax-shield-outer"
      d="M12 3.2l7 2.8v5.5c0 4.6-2.9 8.2-7 9.5-4.1-1.3-7-4.9-7-9.5V6l7-2.8Z"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinejoin="round"
      fill="none"
    />
    <path
      className="ax-shield-core"
      d="M9.1 12.1l2 2 3.8-4.1"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
