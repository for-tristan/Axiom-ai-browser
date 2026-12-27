import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import 'theme.dart';

const _formats = {
  'pdf': 'PDF',
  'doc': 'Word',
  'md': 'Markdown',
  'txt': 'Text',
};

/// Lets the user pick tabs and a format, then writes the report file.
/// Pops with {id, title, path, content}.
class ReportSheet extends StatefulWidget {
  const ReportSheet({
    super.key,
    required this.name,
    required this.tabs,
    this.preselectAll = false,
  });

  final bool preselectAll;

  final String name;
  final List<Map<String, dynamic>> tabs;

  @override
  State<ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends State<ReportSheet> {
  late final Set<int> _selected = {
    if (widget.preselectAll)
      for (var i = 0; i < widget.tabs.length; i++) i,
  };
  String _format = 'pdf';
  bool _busy = false;

  /// Downloads a page and returns a plain-text excerpt of it.
  Future<String> _pageText(String url) async {
    try {
      final address = url.startsWith('http') ? url : 'https://$url';
      final response = await Dio().get<String>(
        address,
        options: Options(
          responseType: ResponseType.plain,
          receiveTimeout: const Duration(seconds: 10),
          sendTimeout: const Duration(seconds: 10),
        ),
      );
      final text = (response.data ?? '')
          .replaceAll(
        RegExp(
          r'<(script|style|noscript|svg|head)\b.*?</\1>',
          caseSensitive: false,
          dotAll: true,
        ),
        ' ',
      )
          .replaceAll(RegExp(r'<[^>]*>'), ' ')
          .replaceAll('&nbsp;', ' ')
          .replaceAll('&amp;', '&')
          .replaceAll('&quot;', '"')
          .replaceAll('&#39;', "'")
          .replaceAll(RegExp(r'\s+'), ' ')
          .trim();
      if (text.isEmpty) return 'No readable text on this page.';
      return text.length > 3000 ? '${text.substring(0, 3000)}...' : text;
    } catch (_) {
      return 'Could not load this page.';
    }
  }

  Future<List<int>> _pdf(String title, List<List<String>> sections) async {
    final font = pw.Font.ttf(await rootBundle.load('assets/fonts/Inter.ttf'));
    final document = pw.Document();
    document.addPage(
      pw.MultiPage(
        theme: pw.ThemeData.withFont(base: font, bold: font),
        build: (_) => [
          pw.Header(level: 0, text: title),
          for (final s in sections) ...[
            pw.Header(level: 1, text: s[0]),
            pw.Text(s[1], style: const pw.TextStyle(color: PdfColors.blue)),
            pw.SizedBox(height: 6),
            for (var i = 0; i < s[2].length; i += 500)
              pw.Paragraph(
                text: s[2].substring(i, (i + 500).clamp(0, s[2].length)),
              ),
          ],
        ],
      ),
    );
    return document.save();
  }

  Future<void> _create() async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      // Each section is [title, url, text].
      final sections = await Future.wait([
        for (final i in _selected.toList()..sort())
              () async {
            final url = '${widget.tabs[i]['url'] ?? ''}';
            return ['${widget.tabs[i]['title']}', url, await _pageText(url)];
          }(),
      ]);
      final title = '${widget.name} report';
      final markdown = [
        '# $title',
        for (final s in sections) '\n## ${s[0]}\n${s[1]}\n\n${s[2]}',
      ].join('\n');

      const escape = HtmlEscape();
      final bytes = switch (_format) {
        'pdf' => await _pdf(title, sections),
        'doc' => utf8.encode(
          '<html><head><meta charset="utf-8"></head><body dir="auto">'
              '<h1>${escape.convert(title)}</h1>'
              '${sections.map((s) => '<h2>${escape.convert(s[0])}</h2>'
              '<p>${escape.convert(s[1])}</p>'
              '<p>${escape.convert(s[2])}</p>').join()}'
              '</body></html>',
        ),
        _ => utf8.encode(markdown),
      };

      final dir = await getApplicationDocumentsDirectory();
      final id = '${DateTime.now().microsecondsSinceEpoch}';
      final path = '${dir.path}/report_$id.$_format';
      await File(path).writeAsBytes(bytes);
      if (!mounted) return;
      navigator.pop(<String, dynamic>{
        'id': id,
        'title': '$title (${_formats[_format]})',
        'path': path,
        'content': markdown,
      });
    } catch (e) {
      if (mounted) setState(() => _busy = false);
      messenger.showSnackBar(SnackBar(content: Text('Report failed: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final all = _selected.length == widget.tabs.length;
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.75,
      child: Padding(
        padding: const EdgeInsets.all(BSpace.lg),
        child: Column(
          children: [
            Text('Create report', style: BTypography.headline()),
            CheckboxListTile(
              title: const Text('Select all tabs'),
              value: all && widget.tabs.isNotEmpty,
              onChanged: (_) => setState(() {
                all
                    ? _selected.clear()
                    : _selected.addAll(
                  List.generate(widget.tabs.length, (i) => i),
                );
              }),
            ),
            const Divider(),
            Expanded(
              child: ListView(
                children: [
                  for (var i = 0; i < widget.tabs.length; i++)
                    CheckboxListTile(
                      title: Text('${widget.tabs[i]['title']}'),
                      subtitle: Text('${widget.tabs[i]['url']}', maxLines: 1),
                      value: _selected.contains(i),
                      onChanged: (value) => setState(() {
                        value == true ? _selected.add(i) : _selected.remove(i);
                      }),
                    ),
                ],
              ),
            ),
            Wrap(
              spacing: BSpace.sm,
              children: [
                for (final f in _formats.entries)
                  ChoiceChip(
                    label: Text(f.value),
                    selected: _format == f.key,
                    onSelected: (_) => setState(() => _format = f.key),
                  ),
              ],
            ),
            const SizedBox(height: BSpace.md),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _busy || _selected.isEmpty ? null : _create,
                child: Text(_busy ? 'Creating...' : 'Create report'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}