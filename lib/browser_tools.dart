import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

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

void showLinkPeek(BuildContext context, String url,
    {required Map<String, void Function(String title)> actions}) {
  final future = fetchPreview(url);
  final host = Uri.tryParse(url)?.host ?? url;
  showModalBottomSheet<void>(
    context: context,
    backgroundColor: BColors.surfaceContainerLow,
    isScrollControlled: true,
    builder: (sheet) => SafeArea(
      child: FutureBuilder<LinkPreview>(
        future: future,
        builder: (_, snap) {
          final p = snap.data;
          final title = (p?.title.isNotEmpty ?? false) ? p!.title : host;
          return SingleChildScrollView(
            padding: const EdgeInsets.all(BSpace.md),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (snap.connectionState != ConnectionState.done)
                  const LinearProgressIndicator(),
                if (p != null && p.image.isNotEmpty)
                  Image.network(p.image,
                      height: 150,
                      fit: BoxFit.cover,
                      errorBuilder: (_, e, s) => const SizedBox.shrink()),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Image.network('https://$host/favicon.ico',
                      width: 24,
                      height: 24,
                      errorBuilder: (_, e, s) => const Icon(Icons.public)),
                  title: Text(title, style: BTypography.bodySmall()),
                  subtitle: Text(url, maxLines: 2, overflow: TextOverflow.ellipsis),
                ),
                Text(
                  snap.hasError
                      ? 'Preview unavailable'
                      : p?.description ?? '',
                  maxLines: 3,
                  style: BTypography.bodySmallMuted(),
                ),
                Wrap(
                  spacing: BSpace.sm,
                  children: [
                    for (final action in actions.entries)
                      TextButton(
                        onPressed: () {
                          Navigator.pop(sheet);
                          action.value(title);
                        },
                        child: Text(action.key),
                      ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    ),
  );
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
