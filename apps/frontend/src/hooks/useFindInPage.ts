import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Tab } from "../types/browser";

export interface UseFindInPageParams {
  activeTab: Tab | undefined;
  activeTabId: number;
  activeTabIdRef: RefObject<number>;
  webviewRefs: RefObject<Map<number, ElectronWebviewElement>>;
}

function safeStopFindInPage(wv: ElectronWebviewElement | undefined) {
  try {
    wv?.stopFindInPage?.("clearSelection");
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

function safeFindInPage(
  wv: ElectronWebviewElement | undefined,
  text: string,
  options: { forward: boolean; findNext: boolean; matchCase: boolean },
) {
  try {
    wv?.findInPage?.(text, options);
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

export function useFindInPage({
  activeTab,
  activeTabId,
  activeTabIdRef,
  webviewRefs,
}: UseFindInPageParams) {
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findMatchCase, setFindMatchCase] = useState(false);
  const [findResult, setFindResult] = useState({ active: 0, total: 0 });
  const findInputRef = useRef<HTMLInputElement>(null);

  function handleFindInPage() {
    if (!activeTab?.initialUrl || activeTab.internalPage) return;
    setFindOpen(true);
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }

  function handleFindClose() {
    setFindOpen(false);
    setFindResult({ active: 0, total: 0 });
    safeStopFindInPage(webviewRefs.current.get(activeTabIdRef.current));
  }

  function handleFindNext(forward: boolean) {
    if (!findQuery.trim()) return;
    safeFindInPage(webviewRefs.current.get(activeTabIdRef.current), findQuery, {
      forward,
      findNext: true,
      matchCase: findMatchCase,
    });
  }

  useEffect(() => {
    if (!findOpen) return;
    const wv = webviewRefs.current.get(activeTabId);
    if (!wv) return;
    if (!findQuery.trim()) {
      safeStopFindInPage(wv);
      queueMicrotask(() => setFindResult({ active: 0, total: 0 }));
      return;
    }
    safeFindInPage(wv, findQuery, {
      forward: true,
      findNext: false,
      matchCase: findMatchCase,
    });
  }, [findOpen, findQuery, findMatchCase, activeTabId, webviewRefs]);

  const prevFindTabIdRef = useRef(activeTabId);
  useEffect(() => {
    if (prevFindTabIdRef.current !== activeTabId) {
      safeStopFindInPage(webviewRefs.current.get(prevFindTabIdRef.current));
      prevFindTabIdRef.current = activeTabId;
      setFindOpen(false);
      setFindResult({ active: 0, total: 0 });
    }
  }, [activeTabId, webviewRefs]);

  return {
    findOpen,
    findQuery,
    setFindQuery,
    findMatchCase,
    setFindMatchCase,
    findResult,
    setFindResult,
    findInputRef,
    handleFindInPage,
    handleFindClose,
    handleFindNext,
  };
}
