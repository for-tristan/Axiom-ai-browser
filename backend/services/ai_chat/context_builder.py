# أقصى عدد حروف ناخده من كل صفحة، لأن الصفحات ممكن تبقى طويلة جداً
# وتزود حجم الطلب للموديل من غير فايدة
MAX_CHARS_PER_PAGE = 16000


def build_context(pages):
    """
    بتحول الصفحات لنص واحد مرقم [1], [2], ... عشان الموديل يفهمه.
    pages: list من dicts، كل واحد فيه 'title' و 'url' و 'content'
    returns: نص واحد فيه كل المصادر
    """
    parts = []
    # start=1 عشان الترقيم يبدأ من 1 مش من 0، ويطابق [1] في الـ System Prompt
    for i, page in enumerate(pages, start=1):
        # BUG-07 fix: use .get() with `or ""` so a missing/None 'content'
        # field doesn't raise AttributeError on .strip(). Currently the
        # pipeline guarantees a string, but this defends against future
        # callers passing partial dicts.
        content = (page.get("content") or "").strip()[:MAX_CHARS_PER_PAGE]
        title = page.get("title") or ""
        url = page.get("url") or ""
        # بنحط الـ title والـ url مع المحتوى عشان نعرضهم في الـ citations بعدين
        parts.append(
            f"[{i}] Title: {title}\n"
            f"URL: {url}\n"
            f"Content: {content}"
        )
    # سطر فاضي بين كل مصدر والتاني عشان الموديل يفرق بينهم
    return "\n\n".join(parts)