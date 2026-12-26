import { useEffect, useMemo, useState } from "react";
import type { HistoryEntry } from "../../hooks/useHistory";
import { SiteFavicon } from "../common/SiteFavicon";
import { ClearSweepIcon, HistoryClockIcon } from "../common/ToolbarIcons";

interface HistoryPageProps {
  entries: HistoryEntry[];
  onOpen: (url: string) => void;
  onRemove: (ids: string[]) => void;
  onClearAll?: () => void;
}

type HistoryRange = "all" | "today" | "yesterday" | "week" | "older";
type ClearRange = "today" | "yesterday" | "week" | "all";

const RANGE_TABS: { value: HistoryRange; label: string; icon: string }[] = [
  { value: "all", label: "All History", icon: "history" },
  { value: "today", label: "Today", icon: "today" },
  { value: "yesterday", label: "Yesterday", icon: "event" },
  { value: "week", label: "Last 7 Days", icon: "date_range" },
  { value: "older", label: "Older History", icon: "inventory_2" },
];

function dayLabel(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (left: Date, right: Date) =>
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate();

  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function entryRange(timestamp: number): "today" | "yesterday" | "week" | "older" {
  const date = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfEntry = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  const dayMs = 86_400_000;
  const dayDiff = Math.round((startOfToday - startOfEntry) / dayMs);
  if (dayDiff <= 0) return "today";
  if (dayDiff === 1) return "yesterday";
  if (dayDiff <= 6) return "week";
  return "older";
}

export function HistoryPage({
  entries,
  onOpen,
  onRemove,
  onClearAll,
}: HistoryPageProps) {
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [range, setRange] = useState<HistoryRange>("all");
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearRange, setClearRange] = useState<ClearRange>("all");

  useEffect(() => {
    if (!showClearModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setShowClearModal(false);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [showClearModal]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const byRange =
      range === "all"
        ? entries
        : entries.filter((entry) => entryRange(entry.visitedAt) === range);
    return query
      ? byRange.filter((entry) =>
          `${entry.title} ${entry.url}`.toLowerCase().includes(query),
        )
      : byRange;
  }, [entries, search, range]);

  const groups = useMemo(() => {
    const result = new Map<string, HistoryEntry[]>();
    filtered.forEach((entry) => {
      const label = dayLabel(entry.visitedAt);
      result.set(label, [...(result.get(label) ?? []), entry]);
    });
    return Array.from(result.entries());
  }, [filtered]);

  const counts = useMemo<Record<HistoryRange, number>>(
    () => {
      const tally: Record<HistoryRange, number> = {
        all: entries.length,
        today: 0,
        yesterday: 0,
        week: 0,
        older: 0,
      };
      for (const entry of entries) {
        tally[entryRange(entry.visitedAt)]++;
      }
      return tally;
    },
    [entries],
  );

  function toggleEntry(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function removeSelected() {
    if (selectedIds.length === 0) return;
    onRemove(selectedIds);
    setSelectedIds([]);
  }

  function handleClearBrowsingData() {
    if (entries.length === 0) return;
    if (onClearAll) {
      onClearAll();
    } else {
      onRemove(entries.map((entry) => entry.id));
    }
    setSelectedIds([]);
  }

  function idsInClearRange(selected: ClearRange): string[] {
    if (selected === "all") return entries.map((entry) => entry.id);
    if (selected === "today") {
      return entries
        .filter((entry) => entryRange(entry.visitedAt) === "today")
        .map((entry) => entry.id);
    }
    if (selected === "yesterday") {
      return entries
        .filter((entry) => entryRange(entry.visitedAt) === "yesterday")
        .map((entry) => entry.id);
    }
    return entries
      .filter((entry) => {
        const r = entryRange(entry.visitedAt);
        return r === "today" || r === "yesterday" || r === "week";
      })
      .map((entry) => entry.id);
  }

  function confirmClear() {
    if (clearRange === "all") {
      handleClearBrowsingData();
    } else {
      const ids = idsInClearRange(clearRange);
      if (ids.length > 0) {
        onRemove(ids);
        setSelectedIds([]);
      }
    }
    setShowClearModal(false);
  }

  function resetFilters() {
    setSearch("");
    setRange("all");
  }

  const hasFilters = search.trim().length > 0 || range !== "all";
  const selectionLabel = `${selectedIds.length} ${
    selectedIds.length === 1 ? "entry" : "entries"
  } selected`;

  return (
    <div className="internal-page-container flex-1 w-full flex flex-col min-h-0 bg-surface">
      <div className="internal-page-split flex-1 flex min-h-0 bg-surface canvas-ambient">
        <aside
          aria-label="History time filters"
          className="history-sidebar border-r border-outline-subtle bg-surface-container-low/55 px-gutter-md py-gutter-xl flex flex-col justify-between gap-gutter-xl"
        >
          <div className="flex flex-col gap-gutter-xs">
            {RANGE_TABS.map((tab) => {
              const isActive = range === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setRange(tab.value)}
                  className={`history-nav-btn w-full px-gutter-md py-gutter-sm rounded-md border border-transparent flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? "is-active"
                      : "text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface"
                  }`}
                >
                  <span className="flex items-center gap-gutter-md min-w-0">
                    {tab.value === "all" ? (
                      <HistoryClockIcon
                        size={17}
                        className={`shrink-0 ${isActive ? "text-primary" : ""}`}
                      />
                    ) : (
                      <span
                        className={`material-symbols-outlined icon-md shrink-0 ${
                          isActive ? "text-primary" : ""
                        }`}
                        aria-hidden="true"
                      >
                        {tab.icon}
                      </span>
                    )}
                    <span className="font-label text-label-md truncate">
                      {tab.label}
                    </span>
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                    {counts[tab.value]}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-subtle">
            <p className="font-body text-body-sm text-on-surface-variant">
              History is stored locally and never leaves your device.
            </p>
          </div>
        </aside>

        <main className="internal-page-main flex-1 min-w-0 min-h-0 flex flex-col overflow-y-auto px-gutter-xl py-gutter-xl">
          <div className="max-w-4xl w-full mx-auto flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-subtle">
              <div className="flex items-baseline gap-gutter-md">
                <h1 className="font-editorial font-normal tracking-[-0.02em] text-headline-md text-on-surface">
                  Browsing History
                </h1>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {entries.length} {entries.length === 1 ? "entry" : "entries"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <div className="relative flex items-center flex-1 min-w-0">
                  <span
                    className="material-symbols-outlined icon-sm text-on-surface-variant absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    id="history-search-input"
                    type="search"
                    aria-label="Search history"
                    placeholder="Search history..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="internal-search-input pl-9 pr-3 py-1.5 w-64 rounded-md bg-surface-container-low border border-outline-subtle font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none transition-colors duration-focus-glow"
                  />
                </div>
                <button
                  id="clear-data-btn"
                  type="button"
                  onClick={() => setShowClearModal(true)}
                  disabled={entries.length === 0}
                  className="px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-subtle hover:bg-surface-container hover:text-on-surface text-on-surface-variant inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:pointer-events-none"
                >
                  <ClearSweepIcon size={16} className="text-primary shrink-0" />
                  <span className="font-label text-label-sm">
                    Clear Browsing Data
                  </span>
                </button>
              </div>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm rounded-md bg-accent-purple-soft/50 border border-primary/30">
                <span className="font-label text-label-sm text-primary tabular-nums">
                  {selectionLabel}
                </span>
                <div className="flex items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="px-gutter-sm py-1 rounded text-on-surface-variant hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="font-label text-label-sm">Cancel</span>
                  </button>
                  <button
                    type="button"
                    onClick={removeSelected}
                    className="px-gutter-md py-1 rounded bg-primary hover:bg-primary/90 text-on-primary inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span
                      className="material-symbols-outlined icon-xs"
                      aria-hidden="true"
                    >
                      delete
                    </span>
                    <span className="font-label text-label-sm text-on-primary">
                      Delete Selected
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div
              id="history-groups-container"
              className="flex flex-col gap-gutter-xl"
            >
              {groups.map(([label, items]) => (
                <section key={label} className="flex flex-col gap-gutter-sm">
                  <h2 className="font-label text-label-md text-on-surface-variant px-gutter-md">
                    {label}
                  </h2>
                  <div className="history-group-card rounded-lg border border-outline-subtle flex flex-col">
                    {items.map((entry) => {
                      const isSelected = selectedIds.includes(entry.id);
                      return (
                        <article
                          key={entry.id}
                          className={`history-row group flex items-center gap-gutter-md px-gutter-md py-gutter-sm border-b border-outline-subtle last:border-b-0 ${
                            isSelected ? "is-selected" : ""
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleEntry(entry.id)}
                            aria-label={`Select ${entry.title}`}
                            className="h-4 w-4 rounded border-outline-subtle text-primary accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          />
                          <span className="w-6 h-6 rounded-md bg-surface-container border border-outline-subtle inline-flex items-center justify-center shrink-0 overflow-hidden">
                            <SiteFavicon url={entry.url} favicon={entry.favicon} className="w-4 h-4 object-contain" iconClassName="icon-sm text-on-surface-variant" />
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpen(entry.url)}
                            className="flex-1 min-w-0 flex flex-col items-start text-left"
                          >
                            <span className="font-body text-body-md text-on-surface truncate w-full">
                              {entry.title || entry.url}
                            </span>
                            <span className="font-mono text-mono-sm text-on-surface-variant truncate w-full">
                              {entry.url}
                            </span>
                          </button>
                          <time
                            dateTime={new Date(entry.visitedAt).toISOString()}
                            className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0"
                          >
                            {new Date(entry.visitedAt).toLocaleTimeString(
                              undefined,
                              { hour: "numeric", minute: "2-digit" },
                            )}
                          </time>
                          <button
                            type="button"
                            onClick={() => onRemove([entry.id])}
                            aria-label={`Remove ${entry.title} from history`}
                            title="Remove from history"
                            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <span
                              className="material-symbols-outlined icon-sm"
                              aria-hidden="true"
                            >
                              close
                            </span>
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {filtered.length === 0 && (
              <div className="relative py-section-lg px-gutter-xl rounded-lg border border-outline-subtle bg-surface-container-low/50 flex flex-col items-center justify-center text-center gap-gutter-md overflow-hidden">
                <div
                  className="empty-glow absolute inset-0 pointer-events-none"
                  aria-hidden="true"
                />
                <div className="relative z-10 w-14 h-14 rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-[28px]" aria-hidden="true">history</span>
                </div>
                <div className="relative z-10 flex flex-col gap-gutter-xs max-w-sm">
                  <h2 className="font-title text-title-md text-on-surface">
                    {hasFilters ? "No matching pages found" : "No browsing history"}
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                    Pages you visit in Axiom will appear here grouped by date,
                    or adjust your search and time filter.
                  </p>
                </div>
                {(entries.length > 0 || hasFilters) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="relative z-10 mt-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span
                      className="material-symbols-outlined icon-sm text-primary"
                      aria-hidden="true"
                    >
                      restart_alt
                    </span>
                    <span className="font-label text-label-md">Show All History</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </main>
      </div>

      {showClearModal && (
        <div
          className="fixed inset-0 z-50 bg-surface/75 backdrop-blur-sm flex items-center justify-center p-gutter-lg"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowClearModal(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-modal-title"
            onMouseDown={(event) => event.stopPropagation()}
            className="modal-panel rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-gutter-sm">
                <span className="w-8 h-8 rounded-md bg-accent-purple-soft border border-primary/30 flex items-center justify-center text-primary">
                  <ClearSweepIcon size={18} />
                </span>
                <h2
                  id="confirm-modal-title"
                  className="font-title text-title-md text-on-surface"
                >
                  Clear Browsing Data
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setShowClearModal(false)}
                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span
                  className="material-symbols-outlined icon-md"
                  aria-hidden="true"
                >
                  close
                </span>
              </button>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant text-pretty">
              Choose a time range to permanently remove visited pages from your
              local browsing history.
            </p>
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="clear-range-select"
                className="font-label text-label-sm text-on-surface-variant"
              >
                Time range
              </label>
              <select
                id="clear-range-select"
                value={clearRange}
                onChange={(event) =>
                  setClearRange(event.target.value as ClearRange)
                }
                className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none"
              >
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="week">Last 7 Days</option>
                <option value="all">All Time</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="font-label text-label-sm">Cancel</span>
              </button>
              <button
                type="button"
                onClick={confirmClear}
                className="px-gutter-md py-gutter-sm rounded-md bg-primary hover:bg-primary/90 text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="font-label text-label-sm text-on-primary">
                  Clear History
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default HistoryPage;
