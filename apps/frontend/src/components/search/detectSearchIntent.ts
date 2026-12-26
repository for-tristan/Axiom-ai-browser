export type SearchIntent = "url" | "ask" | "search";

const QUESTION_PREFIX_RE =
  /^(who|what|why|how|when|where|which|explain|summarize|compare|write|draft|translate|debug|fix|help|tell me|can you|could you|should i|is it|are there|does|do)\b/i;

const SCHEME_RE = /^(https?|axiom|file):\/\//i;
const LOCALHOST_RE = /^localhost(:\d+)?(\/.*)?$/i;
const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/;
const DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/.*)?$/i;

export function detectSearchIntent(raw: string): SearchIntent {
  const trimmed = raw.trim();
  if (!trimmed) return "search";

  if (!/\s/.test(trimmed)) {
    if (
      SCHEME_RE.test(trimmed) ||
      LOCALHOST_RE.test(trimmed) ||
      IPV4_RE.test(trimmed) ||
      DOMAIN_RE.test(trimmed)
    ) {
      return "url";
    }
  }

  const wordCount = trimmed.split(/\s+/).length;
  if (trimmed.endsWith("?") || QUESTION_PREFIX_RE.test(trimmed) || wordCount >= 6) {
    return "ask";
  }

  return "search";
}
