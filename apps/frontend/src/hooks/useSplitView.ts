import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Tab } from "../types/browser";

const SPLIT_RATIO_STORAGE_KEY = "axiom-split-ratio";

const MIN_SPLIT_PANE_PX = 280;

function computeSplitBounds(containerWidth: number): { min: number; max: number } {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return { min: 0.25, max: 0.75 };
  }
  const min = Math.max(0.25, Math.min(0.45, MIN_SPLIT_PANE_PX / containerWidth));
  return { min, max: 1 - min };
}

function clampRatio(v: number, containerWidth = 0): number {
  if (!Number.isFinite(v)) return 0.5;
  const { min, max } = computeSplitBounds(containerWidth);
  return Math.max(min, Math.min(max, v));
}

function readSavedRatio(): number {
  try {
    const raw = window.localStorage.getItem(SPLIT_RATIO_STORAGE_KEY);
    if (raw == null) return 0.5;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return 0.5;
    return clampRatio(parsed);
  } catch {
    return 0.5;
  }
}

function saveRatio(v: number): void {
  try {
    window.localStorage.setItem(SPLIT_RATIO_STORAGE_KEY, String(clampRatio(v)));
  } catch {
    /* ignore */
  }
}

export interface SplitPair {
  leftId: number;
  rightId: number | null;
}

export interface UseSplitViewParams {
  tabs: Tab[];
  activeTabId: number;
  activeWorkspaceId: string;
  selectTab: (id: number) => void;
  closeTab: (id: number) => void;
  addTab: (url?: string, title?: string) => number;
  getSearchUrl: (text: string) => string;
  hostnameOf: (url: string) => string;
}

export function useSplitView({
  tabs,
  activeTabId,
  activeWorkspaceId,
  selectTab,
  closeTab,
  addTab,
  getSearchUrl,
  hostnameOf,
}: UseSplitViewParams) {
  const [splitPairs, setSplitPairs] = useState<SplitPair[]>([]);
  const [splitRatio, setSplitRatioState] = useState<number>(() => readSavedRatio());
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const containerWidthRef = useRef(0);
  const splitRafRef = useRef<number | null>(null);
  const pendingSplitRatioRef = useRef(splitRatio);

  useEffect(() => {
    const el = splitContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = (width: number) => {
      containerWidthRef.current = width;
      setContainerWidth(width);
      if (width > 0) {
        setSplitRatioState((prev) => {
          const clamped = clampRatio(prev, width);
          if (Math.abs(clamped - prev) > 0.001) {
            pendingSplitRatioRef.current = clamped;
            return clamped;
          }
          return prev;
        });
      }
    };
    updateWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (splitRafRef.current != null) {
        cancelAnimationFrame(splitRafRef.current);
        splitRafRef.current = null;
      }
    };
  }, []);

  const setSplitRatioPersisted = useCallback((ratio: number) => {
    const clamped = clampRatio(ratio, containerWidthRef.current);
    pendingSplitRatioRef.current = clamped;
    setSplitRatioState(clamped);
    saveRatio(clamped);
  }, []);

  const handleSetSplitPreset = useCallback(
    (ratio: number) => {
      setSplitRatioPersisted(ratio);
    },
    [setSplitRatioPersisted],
  );

  // Derive only valid, same-workspace split pairs (no cascading effect setState).
  const validSplitPairs = useMemo(() => {
    if (splitPairs.length === 0) return splitPairs;
    return splitPairs.filter((p) => {
      const left = tabs.find((t) => t.id === p.leftId && !t.closing);
      if (!left) return false;
      if (p.rightId === null) return true;
      const right = tabs.find((t) => t.id === p.rightId && !t.closing);
      if (!right) return false;
      return (left.workspaceId ?? activeWorkspaceId) === (right.workspaceId ?? activeWorkspaceId);
    });
  }, [splitPairs, tabs, activeWorkspaceId]);

  const activeSplitPair = useMemo(() => {
    const pair = validSplitPairs.find((p) => p.leftId === activeTabId || p.rightId === activeTabId);
    if (!pair) return undefined;
    const left = tabs.find((t) => t.id === pair.leftId && !t.closing);
    if (!left) return undefined;
    if ((left.workspaceId ?? activeWorkspaceId) !== activeWorkspaceId) return undefined;
    return pair;
  }, [validSplitPairs, activeTabId, tabs, activeWorkspaceId]);

  const leftTab = activeSplitPair
    ? tabs.find((t) => t.id === activeSplitPair.leftId && !t.closing)
    : undefined;
  const rightTab =
    activeSplitPair?.rightId != null
      ? tabs.find((t) => t.id === activeSplitPair.rightId && !t.closing)
      : undefined;

  const splitTabIds = useMemo(() => {
    const ids = new Set<number>();
    for (const p of validSplitPairs) {
      ids.add(p.leftId);
      if (p.rightId !== null) ids.add(p.rightId);
    }
    return ids;
  }, [validSplitPairs]);

  function handleToggleSplitView() {
    if (activeSplitPair) {
      setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
      return;
    }
    setSplitPairs((prev) => [...prev, { leftId: activeTabId, rightId: null }]);
  }

  function handleSplitWithTab(targetId: number) {
    const activeTabObj = tabs.find((t) => t.id === activeTabId);
    const targetTabObj = tabs.find((t) => t.id === targetId);
    if (
      activeTabObj?.internalPage === "workspaces" ||
      targetTabObj?.internalPage === "workspaces"
    ) {
      return;
    }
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

  function handleSplitWithTabOnSide(targetId: number, side: "left" | "right") {
    if (targetId === activeTabId) return;
    const activeTabObj = tabs.find((t) => t.id === activeTabId);
    const targetTabObj = tabs.find((t) => t.id === targetId);
    if (
      activeTabObj?.internalPage === "workspaces" ||
      targetTabObj?.internalPage === "workspaces"
    ) {
      return;
    }
    const nextPair: SplitPair =
      side === "left"
        ? { leftId: targetId, rightId: activeTabId }
        : { leftId: activeTabId, rightId: targetId };
    setSplitPairs((prev) => [
      ...prev.filter(
        (p) =>
          p.leftId !== activeTabId &&
          p.rightId !== activeTabId &&
          p.leftId !== targetId &&
          p.rightId !== targetId,
      ),
      nextPair,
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

  function handleOpenUrlInSplit(url: string): number | undefined {
    const trimmed = url.trim();
    if (!trimmed) return undefined;
    const resolvedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : getSearchUrl(trimmed);
    if (!resolvedUrl) return undefined;
    const newId = addTab(resolvedUrl, hostnameOf(resolvedUrl));
    if (activeSplitPair) {
      const targetLeftId = activeSplitPair.leftId;
      setSplitPairs((prev) =>
        prev.map((p) => (p === activeSplitPair ? { leftId: targetLeftId, rightId: newId } : p)),
      );
    } else {
      setSplitPairs((prev) => [...prev, { leftId: activeTabId, rightId: newId }]);
    }
    selectTab(newId);
    return newId;
  }

  function handleFocusOtherPane() {
    if (!activeSplitPair || activeSplitPair.rightId === null) return;
    const targetId =
      activeTabId === activeSplitPair.leftId ? activeSplitPair.rightId : activeSplitPair.leftId;
    selectTab(targetId);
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
    const closingTab = tabs.find((t) => t.id === closingId);
    const closingWsId = closingTab?.workspaceId ?? activeWorkspaceId;
    const wsTabCount = tabs.filter(
      (t) => !t.closing && (t.workspaceId ?? activeWorkspaceId) === closingWsId,
    ).length;
    setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
    if (survivingId != null) selectTab(survivingId);
    if (wsTabCount > 1) closeTab(closingId);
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
      pendingSplitRatioRef.current = clampRatio(raw, rect.width);
      if (splitRafRef.current == null) {
        splitRafRef.current = requestAnimationFrame(() => {
          splitRafRef.current = null;
          setSplitRatioState(pendingSplitRatioRef.current);
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (splitRafRef.current != null) {
        cancelAnimationFrame(splitRafRef.current);
        splitRafRef.current = null;
      }
      const width = splitContainerRef.current?.getBoundingClientRect().width ?? containerWidthRef.current;
      const finalRatio = clampRatio(pendingSplitRatioRef.current, width);
      pendingSplitRatioRef.current = finalRatio;
      setSplitRatioState(finalRatio);
      saveRatio(finalRatio);
      setIsDraggingSplit(false);
      divider.removeEventListener("pointermove", onMove);
      divider.removeEventListener("pointerup", onUp);
      divider.removeEventListener("pointercancel", onUp);
      divider.removeEventListener("lostpointercapture", onUp);
      try {
        divider.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    };

    divider.addEventListener("pointermove", onMove);
    divider.addEventListener("pointerup", onUp);
    divider.addEventListener("pointercancel", onUp);
    divider.addEventListener("lostpointercapture", onUp);
  }

  const splitBounds = computeSplitBounds(containerWidth);

  return {
    splitPairs,
    splitRatio,
    splitBounds,
    setSplitRatio: setSplitRatioPersisted,
    isDraggingSplit,
    splitContainerRef,
    activeSplitPair,
    leftTab,
    rightTab,
    splitTabIds,
    handleToggleSplitView,
    handleSplitWithTab,
    handleSplitWithTabOnSide,
    handlePickSplitTab,
    handlePickSplitUrl,
    handleOpenUrlInSplit,
    handleFocusOtherPane,
    handleSetSplitPreset,
    handleSwapSplitPanes,
    handleExitSplitToTab,
    handleCloseSplitPane,
    handleSplitDividerPointerDown,
  };
}
