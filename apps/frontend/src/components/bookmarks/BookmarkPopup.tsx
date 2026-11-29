import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import "./BookmarkPopup.css";

interface BookmarkPopupProps {
  isOpen: boolean;
  currentUrl?: string;
  currentTitle?: string;
  currentFavicon?: string;
  bookmark?: BookmarkEntry;
  onClose: () => void;
  onAdd: (
    title: string,
    url: string,
    favicon?: string
  ) => boolean;
  onUpdate: (
    id: string,
    title: string,
    url: string
  ) => boolean;
  onRemove: (id: string) => void;
}

function normalizeUrl(value: string): string | null {
  const input = value.trim();

  if (!input) return null;

  try {
    const parsed = new URL(
      /^https?:\/\//i.test(input)
        ? input
        : `https://${input}`
    );

    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      (!parsed.hostname.includes(".") &&
        parsed.hostname !== "localhost")
    ) {
      return null;
    }

    return parsed.href;
  } catch {
    return null;
  }
}

export function BookmarkPopup(props: BookmarkPopupProps) {
  const {
    isOpen,
    bookmark,
    currentUrl,
    currentTitle,
  } = props;

  if (!isOpen) return null;

  const popupKey = [
    bookmark?.id ?? "new",
    bookmark?.url ?? currentUrl ?? "",
    bookmark?.title ?? currentTitle ?? "",
  ].join("-");

  return (
    <BookmarkPopupContent
      key={popupKey}
      {...props}
    />
  );
}

function BookmarkPopupContent({
  isOpen,
  currentUrl,
  currentTitle,
  currentFavicon,
  bookmark,
  onClose,
  onAdd,
  onUpdate,
  onRemove,
}: BookmarkPopupProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);

  const [title, setTitle] = useState(
    bookmark?.title || currentTitle || ""
  );

  const [url, setUrl] = useState(
    bookmark?.url || currentUrl || ""
  );

  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  // Close when clicking outside the popup.
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      // Keep the popup open when clicking the star button.
      if (
        target instanceof Element &&
        target.closest(".bookmark-tool-wrapper")
      ) {
        return;
      }

      if (
        popupRef.current &&
        !popupRef.current.contains(target)
      ) {
        onClose();
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (savingRef.current) return;

    setError("");
    setSaved(false);

    const normalizedUrl = normalizeUrl(url);
    const cleanTitle = title.trim();

    if (!cleanTitle) {
      setError("Enter a bookmark name.");
      return;
    }

    if (!normalizedUrl) {
      setError("Enter a valid website address.");
      return;
    }

    savingRef.current = true;

    try {
      const success = bookmark
        ? onUpdate(
            bookmark.id,
            cleanTitle,
            normalizedUrl
          )
        : onAdd(
            cleanTitle,
            normalizedUrl,
            currentFavicon
          );

      if (!success) {
        setError(
          "This website is already bookmarked or could not be saved."
        );
        savingRef.current = false;
        return;
      }

      setSaved(true);

      window.setTimeout(() => {
        savingRef.current = false;
        onClose();
      }, 500);
    } catch (error) {
      console.error("Bookmark save failed:", error);
      setError("Failed to save bookmark. Please try again.");
      savingRef.current = false;
    }
  };

  const handleRemove = () => {
    if (!bookmark) return;

    try {
      onRemove(bookmark.id);
      onClose();
    } catch (error) {
      console.error("Bookmark removal failed:", error);
      setError("Failed to remove bookmark.");
    }
  };

  return (
    <div
      className="bookmark-popup"
      ref={popupRef}
      role="dialog"
      aria-label={bookmark ? "Edit bookmark" : "Add bookmark"}
    >
      <div className="bookmark-popup-header">
        <div className="bookmark-popup-heading">
          <span className="bookmark-popup-icon">
            <i className="fa-solid fa-bookmark"></i>
          </span>

          <div>
            <h3>
              {bookmark ? "Edit bookmark" : "Add bookmark"}
            </h3>

            <p>
              {bookmark
                ? "Update saved page"
                : "Save this page"}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="bookmark-popup-close"
          onClick={onClose}
          aria-label="Close"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form onSubmit={handleSave}>
        <div className="bookmark-popup-site">
          {currentFavicon || bookmark?.favicon ? (
            <img
              src={currentFavicon || bookmark?.favicon}
              alt=""
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          ) : (
            <i className="fa-solid fa-globe"></i>
          )}

          <span title={url}>{url}</span>
        </div>

        <label htmlFor="bookmark-popup-name">
          Name
        </label>

        <input
          id="bookmark-popup-name"
          type="text"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setError("");
          }}
          placeholder="Bookmark name"
          autoFocus
        />

        <label htmlFor="bookmark-popup-url">
          Website address
        </label>

        <input
          id="bookmark-popup-url"
          type="text"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setError("");
          }}
          placeholder="https://example.com"
        />

        {error && (
          <p
            className="bookmark-popup-error"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="bookmark-popup-actions">
          {bookmark && (
            <button
              type="button"
              className="bookmark-popup-remove"
              onClick={handleRemove}
            >
              Remove
            </button>
          )}

          <button
            type="submit"
            className={`bookmark-popup-save ${
              saved ? "is-saved" : ""
            }`}
            disabled={saved}
          >
            {saved ? (
              <>
                Saved <i className="fa-solid fa-check"></i>
              </>
            ) : (
              <>
                Done <i className="fa-solid fa-check"></i>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export default BookmarkPopup;