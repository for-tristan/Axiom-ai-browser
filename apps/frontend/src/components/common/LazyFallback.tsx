import React from "react";

export interface LazyFallbackProps {
  compact?: boolean;
}

export const LazyFallback: React.FC<LazyFallbackProps> = ({
  compact = false,
}) => {
  return (
    <div
      className={
        compact
          ? "p-4 flex items-center justify-center text-primary"
          : "flex-1 flex items-center justify-center bg-surface text-primary"
      }
    >
      <div className="tab-loading-ring" aria-label="Loading" />
    </div>
  );
};
