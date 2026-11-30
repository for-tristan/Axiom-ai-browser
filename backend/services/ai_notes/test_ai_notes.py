"""Offline tests for AI Notes (no API key needed)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.normpath(os.path.join(HERE, "..", "..", "api")))

import notes_generator as ng  # noqa: E402


def test_short_page_goes_directly(monkeypatch):
    seen = {}

    def fake(question, pages, system_prompt=None):
        seen["content"] = pages[0]["content"]
        seen["prompt"] = system_prompt
        return "## Notes\n- ok"

    monkeypatch.setattr(ng, "_import_ai_chat", lambda: fake)
    out = ng.generate_notes("T", "http://x", "hello world")
    assert out.startswith("## Notes")
    assert seen["content"] == "hello world"
    assert seen["prompt"] == ng.SYSTEM_PROMPT_NOTES


def test_failure_raises(monkeypatch):
    monkeypatch.setattr(
        ng, "_import_ai_chat",
        lambda: (lambda q, p, system_prompt=None: "I couldn't generate an answer at this time."),
    )
    try:
        ng.generate_notes("T", "", "some text")
        assert False, "should raise"
    except RuntimeError:
        pass


def test_empty_text():
    try:
        ng.generate_notes("T", "", "   ")
        assert False
    except ValueError:
        pass
