import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import 'app_settings.dart' show AppSettings;
import 'axiom_api.dart' show ChatMessage;
import 'chat_history.dart';
import 'theme.dart';

String _newId() => '${DateTime.now().microsecondsSinceEpoch}';

ChatMessage _entry(String text) => ChatMessage(
  id: _newId(),
  role: text.startsWith('You: ') ? 'user' : 'assistant',
  content: text,
  timestamp: DateTime.now(),
);

Dio _client() => Dio(BaseOptions(
  baseUrl: AppSettings.instance.apiUrl.trim().replaceAll(RegExp(r'/+$'), ''),
  connectTimeout: const Duration(seconds: 8),
  receiveTimeout: const Duration(seconds: 180),
));

String _errorText(Object e) {
  if (e is DioException) {
    final data = e.response?.data;
    if (data is Map && data['detail'] != null) return '${data['detail']}';
    return 'Cannot reach the Axiom backend. Check Settings → AI backend.';
  }
  return '$e';
}

/// The AI Chat / PDF Chat / AI Notes switcher.
class AiTabBar extends StatelessWidget {
  const AiTabBar({super.key, required this.index, required this.onChanged});
  final int index;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    const labels = ['AI Chat', 'PDF Chat', 'AI Notes'];
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.1,
      child: Container(
        margin: const EdgeInsets.all(BSpace.sm),
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          border: Border.all(color: BColors.outlineSubtle),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(
          children: [
            for (var i = 0; i < labels.length; i++)
              Expanded(
                child: InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: () => onChanged(i),
                  child: Container(
                    height: 36,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: i == index ? BColors.primary : null,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(labels[i],
                        style: BTypography.labelSmall(
                            color: i == index
                                ? BColors.onPrimary
                                : BColors.onSurfaceVariant)),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class PdfChatTab extends StatefulWidget {
  const PdfChatTab({super.key, required this.chatId});

  final String chatId;

  @override
  State<PdfChatTab> createState() => _PdfChatTabState();
}

class _PdfChatTabState extends State<PdfChatTab> {
  final _question = TextEditingController();
  final _log = <String>[];
  String? _docId;
  String? _name;
  bool _busy = false;
  late String _saveId = widget.chatId;

  @override
  void initState() {
    super.initState();
    final saved = ChatHistory.instance.find(widget.chatId);
    if (saved == null) return;
    _docId = saved.docId;
    _name = saved.title;
    _log.addAll(saved.messages.map((m) => m.content));
  }

  Future<void> _persist() async {
    if (_docId == null) return;
    await ChatHistory.instance.save(
      _saveId,
      [for (final line in _log) _entry(line)],
      null,
      kind: 'pdf',
      title: _name,
      docId: _docId,
    );
  }

  @override
  void dispose() {
    _question.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() job) async {
    setState(() => _busy = true);
    try {
      await job();
    } catch (e) {
      if (mounted) _log.add(_errorText(e));
    }
    await _persist();
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _pick() async {
    final file = await openFile(acceptedTypeGroups: const [
      XTypeGroup(
          label: 'PDF', extensions: ['pdf'], mimeTypes: ['application/pdf']),
    ]);
    if (file == null) return;
    await _run(() async {
      if (await file.length() > 25 * 1024 * 1024) {
        throw 'PDF is larger than 25 MB.';
      }
      final response = await _client().post<Map<String, dynamic>>(
        '/pdf/upload',
        data: FormData.fromMap({
          'file': MultipartFile.fromBytes(await file.readAsBytes(),
              filename: file.name),
        }),
      );
      // A different file starts a new saved chat.
      if (_docId != null) _saveId = _newId();
      _docId = response.data!['doc_id'] as String;
      _name = file.name;
      _log.clear();
    });
  }

  Future<void> _ask() async {
    final text = _question.text.trim();
    if (text.isEmpty || _docId == null || _busy) return;
    _question.clear();
    _log.add('You: $text');
    await _run(() async {
      final response = await _client().post<Map<String, dynamic>>(
        '/pdf/$_docId/ask',
        data: {'question': text},
      );
      _log.add(response.data!['answer'] as String);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(BSpace.md),
      child: Column(
        children: [
          OutlinedButton.icon(
            onPressed: _busy ? null : _pick,
            icon: const Icon(Icons.picture_as_pdf_outlined),
            label: Text(_name ?? 'Choose a PDF',
                overflow: TextOverflow.ellipsis),
          ),
          Expanded(
            child: ListView(
              children: [
                for (final line in _log)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: BSpace.xs),
                    child: SelectableText(line, style: BTypography.bodySmall()),
                  ),
              ],
            ),
          ),
          if (_busy) const LinearProgressIndicator(),
          TextField(
            controller: _question,
            enabled: _docId != null && !_busy,
            onSubmitted: (_) => _ask(),
            decoration: InputDecoration(
              hintText:
              _docId == null ? 'Choose a PDF first' : 'Ask about this PDF',
              suffixIcon: IconButton(
                  onPressed: _ask, icon: const Icon(Icons.arrow_upward)),
            ),
          ),
        ],
      ),
    );
  }
}

class AiNotesTab extends StatefulWidget {
  const AiNotesTab({
    super.key,
    required this.chatId,
    this.url,
    this.title,
    this.content,
  });

  final String chatId;
  final String? url;
  final String? title;
  final String? content;

  @override
  State<AiNotesTab> createState() => _AiNotesTabState();
}

class _AiNotesTabState extends State<AiNotesTab> {
  String? _notes;
  bool _busy = false;
  late String _saveId = widget.chatId;

  @override
  void initState() {
    super.initState();
    final saved = ChatHistory.instance.find(widget.chatId);
    if (saved == null) return;
    _notes = saved.messages.first.content;
    // Keep these notes; anything generated now is saved separately.
    _saveId = _newId();
  }

  bool get _hasPage =>
      (widget.url?.trim().isNotEmpty ?? false) ||
          (widget.content?.trim().isNotEmpty ?? false);

  Future<void> _generate() async {
    setState(() => _busy = true);
    String result;
    try {
      final response = await _client().post<Map<String, dynamic>>(
        '/notes/generate',
        data: {
          'page_url': widget.url,
          'page_title': widget.title,
          'page_content': widget.content,
          'save': true,
        },
      );
      result = response.data!['notes'] as String;
      await ChatHistory.instance.save(
        _saveId,
        [_entry(result)],
        null,
        kind: 'notes',
        title: widget.title ?? widget.url ?? 'Page notes',
      );
    } catch (e) {
      result = _errorText(e);
    }
    if (!mounted) return;
    setState(() {
      _notes = result;
      _busy = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(BSpace.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FilledButton.icon(
            onPressed: _hasPage && !_busy ? _generate : null,
            icon: const Icon(Icons.note_add_outlined),
            label: Text(_hasPage
                ? 'Generate notes from this page'
                : 'Open a page first'),
          ),
          const SizedBox(height: BSpace.md),
          if (_busy) const LinearProgressIndicator(),
          if (_notes != null)
            SelectableText(_notes!, style: BTypography.bodySmall()),
        ],
      ),
    );
  }
}