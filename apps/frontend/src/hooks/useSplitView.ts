import { useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Tab } from "../types/browser";

export interface SplitPair {
  leftId: number;
  rightId: number | null;
}

export interface UseSplitViewParams {
  tabs: Tab[];
  activeTabId: number;
  selectTab: (id: number) => void;
  closeTab: (id: number) => void;
  addTab: (url?: string, title?: string) => number;
  getSearchUrl: (text: string) => string;
  hostnameOf: (url: string) => string;
}

export function useSplitView({
  tabs,
  activeTabId,
  selectTab,
  closeTab,
  addTab,
  getSearchUrl,
  hostnameOf,
}: UseSplitViewParams) {
  const [splitPairs, setSplitPairs] = useState<SplitPair[]>([]);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const splitRafRef = useRef<number | null>(null);
  const pendingSplitRatioRef = useRef(0.5);

  const activeSplitPair = useMemo(() => {
    const pair = splitPairs.find((p) => p.leftId === activeTabId || p.rightId === activeTabId);
    if (!pair) return undefined;
    const left = tabs.find((t) => t.id === pair.leftId && !t.closing);
    if (!left) return undefined;
    if (pair.rightId !== null) {
      const right = tabs.find((t) => t.id === pair.rightId && !t.closing);
      if (!right) return undefined;
    }
    return pair;
  }, [splitPairs, activeTabId, tabs]);

  const leftTab = activeSplitPair
    ? tabs.find((t) => t.id === activeSplitPair.leftId && !t.closing)
    : undefined;
  const rightTab =
    activeSplitPair?.rightId != null
      ? tabs.find((t) => t.id === activeSplitPair.rightId && !t.closing)
      : undefined;

  const splitTabIds = useMemo(() => {
    const ids = new Set<number>();
    for (const p of splitPairs) {
      const leftOk = tabs.some((t) => t.id === p.leftId && !t.closing);
      const rightOk = p.rightId === null || tabs.some((t) => t.id === p.rightId && !t.closing);
      if (leftOk && rightOk) {
        ids.add(p.leftId);
        if (p.rightId !== null) ids.add(p.rightId);
      }
    }
    return ids;
  }, [splitPairs, tabs]);

  function handleToggleSplitView() {
    if (activeSplitPair) {
      setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
      return;
    }
    setSplitPairs((prev) => [...prev, { leftId: activeTabId, rightId: null }]);
  }

  function handleSplitWithTab(targetId: number) {
    if (targetId === activeTabId) {
      if (!activeSplitPair) {
        setSplitPairs((prev) => [...prev, { leftId: activeTabId, rightId: null }]);
      }
      return;
    }
    setSplitPairs((prev) => [
      ...prev.filter(
        (p) =>
          p.leftId !== activeTabId &&
          p.rightId !== activeTabId &&
          p.leftId !== targetId &&
          p.rightId !== targetId,
      ),
      { leftId: activeTabId, rightId: targetId },
    ]);
    selectTab(targetId);
  }

  function handlePickSplitTab(tabId: number) {
    if (!activeSplitPair) return;
    setSplitPairs((prev) =>
      prev
        .filter((p) => p === activeSplitPair || (p.leftId !== tabId && p.rightId !== tabId))
        .map((p) => (p === activeSplitPair ? { ...p, rightId: tabId } : p)),
    );
    selectTab(tabId);
  }

  function handlePickSplitUrl(input: string) {
    if (!activeSplitPair) return;
    const url = getSearchUrl(input);
    if (!url) return;
    const leftId = activeSplitPair.leftId;
    const newId = addTab(url, hostnameOf(url));
    setSplitPairs((prev) =>
      prev.map((p) => (p.leftId === leftId && p.rightId === null ? { ...p, rightId: newId } : p)),
    );
  }

  function handleSwapSplitPanes() {
    if (!activeSplitPair || activeSplitPair.rightId === null) return;
    setSplitPairs((prev) =>
      prev.map((p) => (p === activeSplitPair ? { leftId: p.rightId!, rightId: p.leftId } : p)),
    );
  }

  function handleExitSplitToTab(keepTabId: number) {
    if (!activeSplitPair) return;
    setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
    selectTab(keepTabId);
  }

  function handleCloseSplitPane(side: "left" | "right") {
    if (!activeSplitPair) return;
    if (side === "right" && activeSplitPair.rightId === null) {
      setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
      return;
    }
    const closingId = side === "left" ? activeSplitPair.leftId : activeSplitPair.rightId!;
    const survivingId = side === "left" ? activeSplitPair.rightId : activeSplitPair.leftId;
    setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
    if (survivingId != null) selectTab(survivingId);
    if (tabs.length > 1) closeTab(closingId);
  }

  function handleSplitDividerPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const divider = e.currentTarget;
    divider.setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);

    const onMove = (ev: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const raw = (ev.clientX - rect.left) / rect.width;
      pendingSplitRatioRef.current = Math.max(0.25, Math.min(0.75, raw));
      if (splitRafRef.current == null) {
        splitRafRef.current = requestAnimationFrame(() => {
          splitRafRef.current = null;
          setSplitRatio(pendingSplitRatioRef.current);
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (splitRafRef.current != null) {
        cancelAnimationFrame(splitRafRef.current);
        splitRafRef.current = null;
      }
      setSplitRatio(pendingSplitRatioRef.current);
      setIsDraggingSplit(false);
      divider.removeEventListener("pointermove", onMove);
      divider.removeEventListener("pointerup", onUp);
      divider.removeEventListener("pointercancel", onUp);
      try {
        divider.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    };

    divider.addEventListener("pointermove", onMove);
    divider.addEventListener("pointerup", onUp);
    divider.addEventListener("pointercancel", onUp);
  }

  return {
    splitPairs,
    splitRatio,
    setSplitRatio,
    isDraggingSplit,
    splitContainerRef,
    activeSplitPair,
    leftTab,
    rightTab,
    splitTabIds,
    handleToggleSplitView,
    handleSplitWithTab,
    handlePickSplitTab,
    handlePickSplitUrl,
    handleSwapSplitPanes,
    handleExitSplitToTab,
    handleCloseSplitPane,
    handleSplitDividerPointerDown,
  };
}
