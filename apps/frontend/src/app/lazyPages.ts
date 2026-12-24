import React from "react";

export const LazySettingsPage = React.lazy(() =>
  import("../components/settings/SettingsPage").then((m) => ({
    default: m.SettingsPage,
  }))
);

export const LazyBookmarksPage = React.lazy(() =>
  import("../components/bookmarks/BookmarksPage").then((m) => ({
    default: m.BookmarksPage,
  }))
);

export const LazyHistoryPage = React.lazy(() =>
  import("../components/history/HistoryPage").then((m) => ({
    default: m.HistoryPage,
  }))
);

export const LazyDownloadsPanel = React.lazy(() =>
  import("../components/downloads/DownloadsPanel").then((m) => ({
    default: m.DownloadsPanel,
  }))
);

export const LazyPdfViewer = React.lazy(() =>
  import("../components/pdf/PdfViewer").then((m) => ({
    default: m.PdfViewer,
  }))
);

export const LazyAIChat = React.lazy(
  () => import("../features/assistant/AIChat")
);

export const LazyCommandPalette = React.lazy(() =>
  import("../components/search/CommandPalette").then((m) => ({
    default: m.CommandPalette,
  }))
);

export const LazyReadingModeOverlay = React.lazy(() =>
  import("../components/reader/ReadingModeOverlay").then((m) => ({
    default: m.ReadingModeOverlay,
  }))
);

export const LazyWorkspaceOverview = React.lazy(() =>
  import("../components/workspaces/WorkspaceOverview").then((m) => ({
    default: m.WorkspaceOverview,
  })),
);
