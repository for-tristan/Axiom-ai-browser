import 'package:flutter/material.dart';

import 'theme.dart';

/// Lightweight Markdown renderer: headings, lists, quotes, code blocks,
/// bold, italic, inline code and links.
class MarkdownView extends StatelessWidget {
  const MarkdownView(this.data, {super.key});

  final String data;

  @override
  Widget build(BuildContext context) {
    final blocks = <Widget>[];
    final code = <String>[];
    var inCode = false;

    for (final line in data.replaceAll('\r\n', '\n').split('\n')) {
      final text = line.trim();
      if (text.startsWith('```')) {
        if (inCode) {
          blocks.add(_code(code.join('\n')));
          code.clear();
        }
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        code.add(line);
        continue;
      }
      if (text.isEmpty) {
        blocks.add(const SizedBox(height: 8));
        continue;
      }
      final heading = RegExp(r'^(#{1,6})\s+(.*)').firstMatch(text);
      final bullet = RegExp(r'^[-*+]\s+(.*)').firstMatch(text);
      final number = RegExp(r'^(\d+)[.)]\s+(.*)').firstMatch(text);
      if (heading != null) {
        final style = heading[1]!.length <= 2
            ? BTypography.headline()
            : BTypography.title();
        blocks.add(_rich(heading[2]!, style));
      } else if (bullet != null) {
        blocks.add(_listItem('•', bullet[1]!));
      } else if (number != null) {
        blocks.add(_listItem('${number[1]}.', number[2]!));
      } else if (text.startsWith('>')) {
        blocks.add(
          Container(
            padding: const EdgeInsets.only(left: 8),
            decoration: BoxDecoration(
              border: Border(
                left: BorderSide(color: BColors.primary, width: 3),
              ),
            ),
            child: _rich(
              text.substring(1).trim(),
              BTypography.bodySmallMuted(),
            ),
          ),
        );
      } else {
        blocks.add(_rich(text, BTypography.bodySmall()));
      }
    }
    // An unclosed code fence still shows its content.
    if (code.isNotEmpty) blocks.add(_code(code.join('\n')));

    return SelectionArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: blocks,
      ),
    );
  }

  Widget _listItem(String marker, String text) => Padding(
    padding: const EdgeInsets.only(bottom: 2),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('$marker  ', style: BTypography.bodySmall()),
        Flexible(child: _rich(text, BTypography.bodySmall())),
      ],
    ),
  );

  Widget _code(String text) => Container(
    width: double.infinity,
    margin: const EdgeInsets.symmetric(vertical: 4),
    padding: const EdgeInsets.all(10),
    decoration: BoxDecoration(
      color: BColors.surfaceContainerHigh,
      borderRadius: BorderRadius.circular(8),
    ),
    child: SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Text(text, style: BTypography.monoSmall(color: BColors.onSurface)),
    ),
  );

  Widget _rich(String text, TextStyle style) {
    final pattern = RegExp(r'\*\*(.+?)\*\*|`([^`]+)`|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)');
    final spans = <InlineSpan>[];
    var last = 0;
    for (final m in pattern.allMatches(text)) {
      spans.add(TextSpan(text: text.substring(last, m.start)));
      if (m[1] != null) {
        spans.add(TextSpan(
          text: m[1],
          style: const TextStyle(
            fontWeight: FontWeight.w700,
            fontVariations: [FontVariation('wght', 700)],
          ),
        ));
      } else if (m[2] != null) {
        spans.add(TextSpan(
          text: m[2],
          style: TextStyle(
            fontFamily: 'Source Code Pro',
            backgroundColor: BColors.surfaceContainerHigh,
          ),
        ));
      } else if (m[3] != null) {
        spans.add(TextSpan(
          text: m[3],
          style: const TextStyle(fontStyle: FontStyle.italic),
        ));
      } else {
        spans.add(TextSpan(
          text: '${m[4]} (${m[5]})',
          style: TextStyle(color: BColors.primary),
        ));
      }
      last = m.end;
    }
    spans.add(TextSpan(text: text.substring(last)));
    return Text.rich(TextSpan(style: style, children: spans));
  }
}