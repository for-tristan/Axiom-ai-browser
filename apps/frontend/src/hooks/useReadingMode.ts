import { useState } from "react";
import type { RefObject } from "react";
import type { ReaderArticle } from "../components/reader/ReadingModeOverlay";
import type { Tab } from "../types/browser";

export interface UseReadingModeParams {
  activeTab: Tab | undefined;
  activeTabId: number;
  webviewRefs: RefObject<Map<number, ElectronWebviewElement>>;
  showToast: (message: string, icon?: string) => void;
}

const EXTRACT_ARTICLE_SCRIPT = `
  (function () {
    var root = document.querySelector('article, main, [role="main"]') || document.body;
    var titleEl = document.querySelector('h1') || document.querySelector('title');
    var title = (titleEl && titleEl.innerText ? titleEl.innerText : document.title || '').trim();
    var siteMeta = document.querySelector('meta[property="og:site_name"]');
    var bylineEl = document.querySelector('[rel="author"], .byline, .author');
    var blocks = [];
    var nodes = root.querySelectorAll('h2, h3, p, blockquote, pre, li');
    for (var i = 0; i < nodes.length && blocks.length < 180; i++) {
      var el = nodes[i];
      var tag = el.tagName.toLowerCase();
      var txt = (el.innerText || el.textContent || '').trim();
      if (!txt || txt.length < 2) continue;
      if ((tag === 'p' || tag === 'li') && txt.length < 12) continue;
      blocks.push({ type: tag, text: txt.slice(0, 4000) });
    }
    return {
      title: title || document.title || location.hostname,
      siteName: siteMeta ? siteMeta.content : location.hostname.replace(/^www\\./, ''),
      byline: bylineEl ? (bylineEl.innerText || '').trim().slice(0, 120) : undefined,
      url: location.href,
      blocks: blocks
    };
  })()
`;

export function useReadingMode({
  activeTab,
  activeTabId,
  webviewRefs,
  showToast,
}: UseReadingModeParams) {
  const [readingArticleByTab, setReadingArticleByTab] = useState<
    Record<number, ReaderArticle | undefined>
  >({});

  const activeReadingArticle = readingArticleByTab[activeTabId];

  function clearReadingMode(tabId: number) {
    setReadingArticleByTab((prev) => ({ ...prev, [tabId]: undefined }));
  }

  async function handleToggleReadingMode() {
    if (!activeTab || !activeTab.initialUrl || activeTab.internalPage) return;
    if (readingArticleByTab[activeTab.id]) {
      setReadingArticleByTab((prev) => ({ ...prev, [activeTab.id]: undefined }));
      return;
    }
    const wv = webviewRefs.current.get(activeTab.id);
    if (!wv) return;
    try {
      const result = (await wv.executeJavaScript(EXTRACT_ARTICLE_SCRIPT)) as ReaderArticle | null;
      if (result && Array.isArray(result.blocks) && result.blocks.length > 0) {
        setReadingArticleByTab((prev) => ({ ...prev, [activeTab.id]: result }));
      } else {
        showToast("Couldn't extract article for Reading Mode", "menu_book");
      }
    } catch {
      showToast("Couldn't open Reading Mode on this page", "menu_book");
    }
  }

  return {
    readingArticleByTab,
    activeReadingArticle,
    clearReadingMode,
    handleToggleReadingMode,
  };
}
