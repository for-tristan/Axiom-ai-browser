"""Regression tests for BUG-01 / BUG-02 in BraveSearchProvider.

Run from inside the web_search folder:

    cd backend/services/web_search
    python -m pytest test_brave_null_web.py -v     # via pytest
    python test_brave_null_web.py                  # standalone (no pytest)

Why this file exists
---------------------
The Brave Search API legitimately returns `{"web": null}` for queries
that have no web results. The original code did:

    for i, item in enumerate(data.get("web", {}).get("results", []) or []):

When the JSON contains `"web": null`, the key IS present (so
dict.get(key, default) returns None — NOT the default `{}`), and the
subsequent `None.get("results", [])` raised:

    AttributeError: 'NoneType' object has no attribute 'get'

That AttributeError propagated out of `BraveSearchProvider.search()`,
out of `search_for_pages()`, and was caught by the broad
`except Exception` in `pipeline.search_for_answer`, producing the
user-visible message:
    "I couldn't complete the search (error: 'NoneType' object has no
    attribute 'get'). Please try rephrasing your question."

These tests pin the fix:
  * `web: null`  → returns [] (no crash)
  * `web` absent → returns [] (no crash)
  * non-JSON body → raises SearchProviderError (not raw ValueError)
  * happy path   → returns SearchResult objects
  * `search_for_answer` never raises for any input
"""

from __future__ import annotations

import sys
from unittest.mock import patch, MagicMock

# Make sibling modules importable when running this file directly.
from search_providers import BraveSearchProvider, SearchProviderError
from result import SearchResult


# ── Tiny standalone test framework (matches test_web_search.py style) ───
PASSED = 0
FAILED = 0


def check(condition, label: str):
    """Assert condition is truthy and print a PASS/FAIL line."""
    global PASSED, FAILED
    if condition:
        PASSED += 1
        print(f"  PASS  {label}")
    else:
        FAILED += 1
        print(f"  FAIL  {label}")


def check_raises(fn, exc_type, label: str):
    """Assert fn() raises exc_type."""
    global PASSED, FAILED
    try:
        fn()
    except exc_type:
        PASSED += 1
        print(f"  PASS  {label}")
        return
    except Exception as exc:
        FAILED += 1
        print(f"  FAIL  {label} (wrong exception: {type(exc).__name__})")
        return
    FAILED += 1
    print(f"  FAIL  {label} (no exception raised)")


def section(title: str):
    print(f"\n=== {title} ===")


def _make_response(json_data=None, status_code=200, json_side_effect=None):
    """Build a mock requests.Response."""
    mock = MagicMock()
    mock.status_code = status_code
    if json_side_effect is not None:
        mock.json.side_effect = json_side_effect
    else:
        mock.json.return_value = json_data
    mock.raise_for_status.return_value = None
    return mock


# ── Tests ───────────────────────────────────────────────────────────────

def test_brave_web_null_does_not_crash():
    """BUG-01 regression: Brave returning web:null must not raise AttributeError."""
    with patch("search_providers.requests.get") as mock_get:
        mock_get.return_value = _make_response({"query": {}, "web": None})
        provider = BraveSearchProvider(api_key="test-key")
        results = provider.search("Python")
        check(results == [], "web:null returns empty list, no crash")


def test_brave_web_missing_does_not_crash():
    """Brave returning no 'web' key must return empty list (not crash)."""
    with patch("search_providers.requests.get") as mock_get:
        mock_get.return_value = _make_response({"query": {}})
        provider = BraveSearchProvider(api_key="test-key")
        results = provider.search("Python")
        check(results == [], "missing 'web' key returns empty list")


def test_brave_non_json_raises_provider_error():
    """BUG-02 regression: non-JSON response must raise SearchProviderError."""
    mock = MagicMock()
    mock.raise_for_status.return_value = None
    mock.json.side_effect = ValueError("No JSON object could be decoded")
    with patch("search_providers.requests.get", return_value=mock):
        provider = BraveSearchProvider(api_key="test-key")
        check_raises(
            lambda: provider.search("Python"),
            SearchProviderError,
            "non-JSON raises SearchProviderError (not ValueError)",
        )


def test_brave_valid_results_returned():
    """Happy path: valid Brave response must return SearchResult objects."""
    payload = {
        "web": {
            "results": [
                {"title": "Python.org", "url": "https://python.org", "description": "Official"},
                {"title": "Python docs", "url": "https://docs.python.org", "description": "Docs"},
            ]
        }
    }
    with patch("search_providers.requests.get") as mock_get:
        mock_get.return_value = _make_response(payload)
        provider = BraveSearchProvider(api_key="test-key")
        results = provider.search("Python", max_results=5)
        check(len(results) == 2, "happy path returns 2 results")
        if results:
            check(
                isinstance(results[0], SearchResult) and results[0].title == "Python.org",
                "results[0] is a SearchResult with title='Python.org'",
            )
            check(results[0].source == "brave", "results[0].source == 'brave'")


def test_brave_skips_items_missing_url_or_title():
    """Items missing url/title must be skipped, not produce empty SearchResults."""
    payload = {
        "web": {
            "results": [
                {"title": "Good", "url": "https://good.example.com"},
                {"title": "No URL", "url": ""},
                {"title": "", "url": "https://no-title.example.com"},
                "not-a-dict",
                {"title": "Also Good", "url": "https://alsogood.example.com"},
            ]
        }
    }
    with patch("search_providers.requests.get") as mock_get:
        mock_get.return_value = _make_response(payload)
        provider = BraveSearchProvider(api_key="test-key")
        results = provider.search("test")
        check(len(results) == 2, "skips items missing url/title or non-dict (expected 2)")
        if len(results) == 2:
            check(
                results[0].url == "https://good.example.com"
                and results[1].url == "https://alsogood.example.com",
                "the two valid items are returned in order",
            )


def test_brave_respects_max_results():
    """max_results caps the number of returned SearchResults."""
    payload = {
        "web": {
            "results": [
                {"title": f"t{i}", "url": f"https://e{i}.example.com"}
                for i in range(10)
            ]
        }
    }
    with patch("search_providers.requests.get") as mock_get:
        mock_get.return_value = _make_response(payload)
        provider = BraveSearchProvider(api_key="test-key")
        results = provider.search("test", max_results=3)
        check(len(results) == 3, "respects max_results=3")


def test_brave_empty_query_returns_empty():
    """Empty/whitespace query short-circuits before any network call."""
    with patch("search_providers.requests.get") as mock_get:
        provider = BraveSearchProvider(api_key="test-key")
        check(provider.search("") == [], "empty string returns []")
        check(provider.search("   ") == [], "whitespace returns []")
        check(mock_get.call_count == 0, "no HTTP call made for empty query")


def test_search_for_answer_always_returns_dict():
    """search_for_answer must always return a dict — never raise."""
    from pipeline import search_for_answer
    queries = [
        "What is Python",
        "What is the Python?",
        "Explain Python",
        "machine learning",
        "",
        "   ",
        "hi",
    ]
    for q in queries:
        try:
            result = search_for_answer(q, fetch_content=False)
            check(
                isinstance(result, dict)
                and "answer" in result
                and "citations" in result
                and "sources" in result,
                f"search_for_answer({q!r}) returns a dict with answer/citations/sources",
            )
        except Exception as exc:
            FAILED_ADD = f"search_for_answer({q!r}) RAISED {type(exc).__name__}: {exc}"
            global FAILED
            FAILED += 1
            print(f"  FAIL  {FAILED_ADD}")


def main():
    """Run all tests."""
    section("BUG-01: null/missing 'web' field")
    test_brave_web_null_does_not_crash()
    test_brave_web_missing_does_not_crash()

    section("BUG-02: non-JSON response guard")
    test_brave_non_json_raises_provider_error()

    section("BraveSearchProvider — happy path + edge cases")
    test_brave_valid_results_returned()
    test_brave_skips_items_missing_url_or_title()
    test_brave_respects_max_results()
    test_brave_empty_query_returns_empty()

    section("search_for_answer never raises")
    test_search_for_answer_always_returns_dict()

    print(f"\n=== Results: {PASSED} passed, {FAILED} failed ===")
    return 0 if FAILED == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
