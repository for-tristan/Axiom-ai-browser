import React from 'react';

export interface StatusUrlPillProps {
  url: string;
}

export const StatusUrlPill: React.FC<StatusUrlPillProps> = ({ url }) => {
  if (!url) return null;
  return (
    <div
      aria-hidden="true"
      className="fixed bottom-2 left-2 z-40 max-w-[460px] px-2.5 py-1 rounded-md bg-surface-container/92 backdrop-blur-md border border-outline-subtle/80 shadow-md font-mono text-[11px] text-on-surface-variant truncate pointer-events-none"
    >
      {url}
    </div>
  );
};
