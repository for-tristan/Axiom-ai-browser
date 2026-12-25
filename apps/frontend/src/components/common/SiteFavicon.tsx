import { useMemo, useState } from "react";

interface SiteFaviconProps {
  url: string;
  favicon?: string;
  className?: string;
  iconClassName?: string;
}

export function SiteFavicon({ url, favicon, className = "w-4 h-4 object-contain", iconClassName = "icon-sm" }: SiteFaviconProps) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    if (favicon && /^(https?:|data:)/i.test(favicon)) {
      list.push(favicon);
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const googleFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`;
        const originFavicon = `${parsed.origin}/favicon.ico`;
        if (!list.includes(googleFavicon)) list.push(googleFavicon);
        if (!list.includes(originFavicon)) list.push(originFavicon);
      }
    } catch {
      // ignore invalid URLs
    }
    return list;
  }, [url, favicon]);

  const [attempt, setAttempt] = useState<{ key: string; index: number }>({
    key: `${url}|${favicon ?? ""}`,
    index: 0,
  });

  const currentKey = `${url}|${favicon ?? ""}`;
  const attemptIndex = attempt.key === currentKey ? attempt.index : 0;

  const src = candidates[attemptIndex];
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={className}
        onError={() => setAttempt({ key: currentKey, index: attemptIndex + 1 })}
      />
    );
  }

  return (
    <span className={`material-symbols-outlined ${iconClassName}`} aria-hidden="true">
      public
    </span>
  );
}
