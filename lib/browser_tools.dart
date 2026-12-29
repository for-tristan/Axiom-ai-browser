import 'dart:ui' show ImageFilter;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart'
    show InAppWebView, InAppWebViewSettings, URLRequest, WebUri;

import 'ai_chat.dart';
import 'theme.dart';

class LinkPreview {
  const LinkPreview(this.title, this.description, this.image);
  final String title;
  final String description;
  final String image;
}

Future<LinkPreview> fetchPreview(String url) async {
  final response = await Dio(BaseOptions(
    connectTimeout: const Duration(seconds: 6),
    receiveTimeout: const Duration(seconds: 8),
    responseType: ResponseType.plain,
  )).get<String>(url);
  final html = response.data ?? '';
  final meta = <String, String>{};
  final attr = RegExp(r'''([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')''');
  for (final tag in RegExp(r'<meta\s[^>]*>', caseSensitive: false).allMatches(html)) {
    final a = {
      for (final m in attr.allMatches(tag[0]!)) m[1]!.toLowerCase(): m[3] ?? m[4] ?? ''
    };
    final key = a['property'] ?? a['name'];
    if (key != null) meta[key.toLowerCase()] = a['content'] ?? '';
  }
  final title = RegExp(r'<title[^>]*>([^<]*)</title>', caseSensitive: false)
      .firstMatch(html)?[1];
  final image = meta['og:image'] ?? '';
  return LinkPreview(
    (meta['og:title'] ?? title ?? '').trim(),
    (meta['og:description'] ?? meta['description'] ?? '').trim(),
    image.isEmpty ? '' : Uri.parse(url).resolve(image).toString(),
  );
}

/// Safari-style link preview: the live page in a card with a menu under it.
void showLinkPeek(BuildContext context, String url,
    {required Map<String, void Function(String title)> actions}) {
  showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Close preview',
    barrierColor: Colors.black54,
    transitionDuration: const Duration(milliseconds: 220),
    transitionBuilder: (_, animation, _, child) {
      final curve = CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutCubic,
      );
      return FadeTransition(
        opacity: curve,
        child: ScaleTransition(
          scale: Tween<double>(begin: 0.9, end: 1).animate(curve),
          child: child,
        ),
      );
    },
    pageBuilder: (_, _, _) => _LinkPeek(url: url, actions: actions),
  );
}

const _peekIcons = <String, IconData>{
  'Open': Icons.explore_outlined,
  'Open in New Tab': Icons.add_box_outlined,
  'Download Linked File': Icons.download_for_offline_outlined,
  'Add to Bookmarks': Icons.bookmark_add_outlined,
  'Copy Link': Icons.copy_outlined,
  'Ask AI': Icons.auto_awesome_outlined,
};

class _LinkPeek extends StatefulWidget {
  const _LinkPeek({required this.url, required this.actions});

  final String url;
  final Map<String, void Function(String title)> actions;

  @override
  State<_LinkPeek> createState() => _LinkPeekState();
}

class _LinkPeekState extends State<_LinkPeek> {
  double _progress = 0;
  bool _showPreview = true;
  String _title = '';

  String get _host => Uri.tryParse(widget.url)?.host ?? widget.url;

  void _run(void Function(String title) action) {
    final title = _title.isEmpty ? _host : _title;
    Navigator.of(context).pop();
    action(title);
  }

  Widget _preview() {
    return ClipRRect(
      borderRadius: BorderRadius.circular(22),
      child: Material(
        color: BColors.surfaceContainerLow,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: BSpace.md),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _showPreview ? _host : widget.url,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: BTypography.bodySmallMuted(),
                    ),
                  ),
                  TextButton(
                    onPressed: () =>
                        setState(() => _showPreview = !_showPreview),
                    child: Text(
                      _showPreview ? 'Hide preview' : 'Show preview',
                    ),
                  ),
                ],
              ),
            ),
            if (_showPreview) ...[
              SizedBox(
                height: 2,
                child: _progress < 1
                    ? LinearProgressIndicator(value: _progress)
                    : null,
              ),
              Expanded(
                // Tapping the preview opens the page.
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () {
                    final open = widget.actions['Open'];
                    if (open != null) _run(open);
                  },
                  child: AbsorbPointer(
                    child: InAppWebView(
                      initialUrlRequest: URLRequest(url: WebUri(widget.url)),
                      initialSettings: InAppWebViewSettings(
                        mediaPlaybackRequiresUserGesture: true,
                        supportZoom: false,
                      ),
                      onProgressChanged: (_, value) {
                        if (mounted) setState(() => _progress = value / 100);
                      },
                      onTitleChanged: (_, title) => _title = title ?? '',
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _menu() {
    return Material(
      color: BColors.surfaceContainer,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final action in widget.actions.entries)
              ListTile(
                dense: true,
                leading: Icon(_peekIcons[action.key] ?? Icons.link, size: 20),
                title: Text(action.key, style: BTypography.bodySmall()),
                onTap: () => _run(action.value),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.sizeOf(context).height;
    return BackdropFilter(
      filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
      child: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => Navigator.of(context).pop(),
          child: Padding(
            padding: const EdgeInsets.all(BSpace.md),
            child: MediaQuery.withClampedTextScaling(
              maxScaleFactor: 1.1,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (_showPreview)
                    Expanded(child: _preview())
                  else
                    SizedBox(height: 56, child: _preview()),
                  const SizedBox(height: BSpace.sm),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: 260,
                      maxHeight: height * 0.4,
                    ),
                    child: _menu(),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Returns JSON {title, text} of the main article.
const extractArticleJs = '''
(function () {
  var root = document.querySelector('article') || document.querySelector('main') || document.body;
  if (!root) return '';
  var blocks = Array.from(root.querySelectorAll('h1,h2,h3,p,li,pre,blockquote'))
    .filter(function (e) { return !e.closest('nav,header,footer,aside,form'); })
    .map(function (e) { return e.innerText.trim(); })
    .filter(function (t) { return t.length > 0; });
  return JSON.stringify({ title: document.title, text: blocks.join('\\n\\n') || root.innerText });
})();
''';

class ReaderPage extends StatefulWidget {
  const ReaderPage({super.key, required this.title, required this.text, required this.url});
  final String title;
  final String text;
  final String url;

  @override
  State<ReaderPage> createState() => _ReaderPageState();
}

class _ReaderPageState extends State<ReaderPage> {
  double _size = 18;
  double _spacing = 1.6;
  double _progress = 0;
  int _theme = 0;

  static const _paper = [Color(0xFF111216), Color(0xFFFFFFFF), Color(0xFFF4ECD8)];
  static const _ink = [Color(0xFFE6E6EA), Color(0xFF1B1B1F), Color(0xFF433422)];

  void _summarize() {
    final text = widget.text.length > 8000 ? widget.text.substring(0, 8000) : widget.text;
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => AiChatPage(
        initialPrompt: 'Summarize this article.',
        pageContext: text,
        pageContextTitle: widget.title,
        pageUrl: widget.url,
        pageTitle: widget.title,
      ),
    ));
  }

  Widget _button(IconData icon, String tip, VoidCallback onPressed) => IconButton(
      tooltip: tip, color: _ink[_theme], icon: Icon(icon), onPressed: onPressed);

  @override
  Widget build(BuildContext context) {
    final minutes = (widget.text.split(RegExp(r'\s+')).length / 220).ceil();
    final style = TextStyle(color: _ink[_theme], fontSize: _size, height: _spacing);
    return Scaffold(
      backgroundColor: _paper[_theme],
      appBar: AppBar(
        backgroundColor: _paper[_theme],
        foregroundColor: _ink[_theme],
        title: Text('$minutes min read', style: const TextStyle(fontSize: 15)),
        actions: [
          _button(Icons.text_decrease, 'Smaller text',
                  () => setState(() => _size = (_size - 2).clamp(12, 30))),
          _button(Icons.text_increase, 'Larger text',
                  () => setState(() => _size = (_size + 2).clamp(12, 30))),
          _button(Icons.format_line_spacing, 'Line spacing',
                  () => setState(() => _spacing = _spacing >= 2 ? 1.3 : _spacing + 0.35)),
          _button(Icons.palette_outlined, 'Theme',
                  () => setState(() => _theme = (_theme + 1) % 3)),
          _button(Icons.summarize_outlined, 'AI summary', _summarize),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(3),
          child: LinearProgressIndicator(value: _progress, minHeight: 3),
        ),
      ),
      body: NotificationListener<ScrollUpdateNotification>(
        onNotification: (n) {
          final max = n.metrics.maxScrollExtent;
          if (max > 0) {
            setState(() => _progress = (n.metrics.pixels / max).clamp(0.0, 1.0));
          }
          return false;
        },
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: SelectableText('${widget.title}\n\n${widget.text}', style: style),
        ),
      ),
    );
  }
}