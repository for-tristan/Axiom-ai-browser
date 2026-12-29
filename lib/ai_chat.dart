import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'app_settings.dart'
    hide AiUnavailableException, AxiomApi, ChatMessage, Citation;
import 'axiom_api.dart';
import 'axiom_mascot.dart';
import 'chat_history.dart';
import 'markdown_view.dart';
import 'ai_tabs.dart';
import 'report_builder.dart' show fetchPageText;
import 'slash_commands.dart';
import 'tabs_manager.dart';
import 'theme.dart';
import 'workspace_page.dart';

/// Full-screen AI chat, per the mobile design's "full-screen AI chat" and the
/// Axiom phase-1 scope (AI Chat with saved conversations).
///
/// Open it from anywhere with:
///   Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AiChatPage()));
/// or with the current page as context (see BrowserPage).
class AiChatPage extends StatefulWidget {
  const AiChatPage({
    super.key,
    this.initialPrompt,
    this.pageContext,
    this.pageContextTitle,
    this.pageUrl,
    this.pageTitle,
  });

  final String? initialPrompt;

  /// Text extracted from the page the user is reading (optional).
  final String? pageContext;
  final String? pageContextTitle;

  /// URL / title of that page, so the backend can fetch it if no text is sent.
  final String? pageUrl;
  final String? pageTitle;

  @override
  State<AiChatPage> createState() => _AiChatPageState();
}

class _AiChatPageState extends State<AiChatPage> {
  final TextEditingController _input = TextEditingController();
  final ScrollController _scroll = ScrollController();
  final List<ChatMessage> _messages = <ChatMessage>[];
  bool _sending = false;
  int _tab = 0;
  String? _conversationId;
  String _chatId = '${DateTime.now().microsecondsSinceEpoch}';
  bool _showHistory = false;
  String _pdfId = 'pdf-${DateTime.now().microsecondsSinceEpoch}';
  String _notesId = 'notes-${DateTime.now().microsecondsSinceEpoch}';

  Future<void> _persist() =>
      ChatHistory.instance.save(_chatId, _messages, _conversationId);
  String _mode = 'general'; // general | page | search
  bool _backendChecked = false;
  bool _backendAvailable = false;
  String? _unavailableReason;

  bool get _hasPage =>
      (widget.pageContext != null && widget.pageContext!.trim().isNotEmpty) ||
          (widget.pageUrl != null && widget.pageUrl!.trim().isNotEmpty);

  @override
  void initState() {
    super.initState();
    ChatHistory.instance; // load saved chats
    if (_hasPage) _mode = 'page';
    _checkBackend().then((_) {
      if (!mounted) return;
      final prompt = widget.initialPrompt?.trim();
      if (prompt != null && prompt.isNotEmpty) _send(prompt);
    });
  }

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _checkBackend() async {
    final available = await AxiomApi.instance.checkHealth();
    if (!mounted) return;
    setState(() {
      _backendChecked = true;
      _backendAvailable = available;
      _unavailableReason = available ? null : _unavailableMessage();
    });
  }

  String _unavailableMessage() {
    final url = AppSettings.instance.apiUrl;
    return 'Cannot reach the Axiom backend at $url.\n'
        'Start the FastAPI server, or update the API address in Settings → '
        'General → AI backend.';
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      _scroll.animateTo(
        _scroll.position.maxScrollExtent + 60,
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOut,
      );
    });
  }

  Future<void> _send([String? override, String? mode]) async {
    final text = (override ?? _input.text).trim();
    if (text.isEmpty || _sending) return;
    if (override == null && text.startsWith('/')) return _runCommand(text);
    _input.clear();
    final mentioned = [
      for (final m in _mentions.entries)
        if (text.contains('@${m.key}')) m,
    ];

    setState(() {
      _sending = true;
      _messages.add(
        ChatMessage(
          id: 'u-${DateTime.now().microsecondsSinceEpoch}',
          role: 'user',
          content: text,
          timestamp: DateTime.now(),
        ),
      );
    });
    _persist();
    _scrollToEnd();

    try {
      var pageContext = widget.pageContext;
      if (mentioned.isNotEmpty) {
        final pages = await Future.wait([
          for (final m in mentioned)
            fetchPageText(m.value)
                .then((t) => 'Tab "${m.key}" (${m.value}):\n$t'),
        ]);
        pageContext = pages.join('\n\n');
      }
      final answer = await AxiomApi.instance.sendChat(
        message: mentioned.isEmpty
            ? text
            : '$text\n\nAnswer in Markdown with short headings and bullet '
            'points, without tables. When comparing, give the '
            'similarities and the differences. If the tabs do not contain '
            'the information, say so, then answer from general knowledge.',
        mode: mentioned.isNotEmpty ? 'page' : mode ?? _mode,
        pageContext: pageContext,
        pageUrl: widget.pageUrl,
        pageTitle: widget.pageTitle ?? widget.pageContextTitle,
        conversationId: _conversationId,
      );
      _conversationId ??= answer.conversationId;
      if (!mounted) {
        _messages.add(answer.message);
        await _persist();
        return;
      }

      setState(() {
        _messages.add(answer.message);
        _backendAvailable = true;
        _unavailableReason = null;
      });
      await _persist();
    } on AiUnavailableException catch (error) {
      if (!mounted) return;
      setState(() {
        _backendChecked = true;
        _backendAvailable = false;
        _unavailableReason = error.message;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _backendChecked = true;
        _backendAvailable = false;
        _unavailableReason = 'Unexpected error: $error';
      });
    } finally {
      if (mounted) {
        setState(() => _sending = false);
        _scrollToEnd();
      }
    }
  }

  String get _contextLabel => switch (_mode) {
    'page' => 'Chatting about: ${widget.pageContextTitle ?? 'current page'}',
    'search' => 'Search mode',
    _ => 'General knowledge',
  };

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        child: Column(
          children: [
            _buildHeader(),
            Expanded(
              child: Stack(
                children: [
                  Column(
                    children: [
                      AiTabBar(index: _tab, onChanged: (i) => setState(() => _tab = i)),
                      Expanded(
                        child: IndexedStack(
                          index: _tab,
                          children: [
                            Column(
                              children: [
                                if (_mode == 'page') _buildContextBanner(),
                                Expanded(
                                  child: _messages.isEmpty
                                      ? _buildEmpty()
                                      : ListView.builder(
                                    controller: _scroll,
                                    padding: const EdgeInsets.all(BSpace.md),
                                    itemCount: _messages.length + (_sending ? 1 : 0),
                                    itemBuilder: (context, index) {
                                      if (_sending && index == _messages.length) {
                                        return const _TypingIndicator();
                                      }
                                      return _MessageBubble(
                                        message: _messages[index],
                                        onOpenCitation: _openCitation,
                                      );
                                    },
                                  ),
                                ),
                                if (_backendChecked &&
                                    !_backendAvailable &&
                                    _unavailableReason != null)
                                  _BackendNotice(
                                    message: _unavailableReason!,
                                    onRetry: _checkBackend,
                                  ),
                                _buildCommandMenu(),
                                _buildMentionMenu(),
                                _buildComposer(),
                              ],
                            ),
                            PdfChatTab(key: ValueKey(_pdfId), chatId: _pdfId),
                            AiNotesTab(
                              key: ValueKey(_notesId),
                              chatId: _notesId,
                              url: widget.pageUrl,
                              title: widget.pageTitle ?? widget.pageContextTitle,
                              content: widget.pageContext,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (_showHistory)
                    Positioned.fill(
                      child: ChatHistoryPanel(
                        currentIds: {_chatId, _pdfId, _notesId},
                        onNew: _newSession,
                        onOpen: _openChat,
                        onDeleted: (id) {
                          final now = DateTime.now().microsecondsSinceEpoch;
                          if (id == _chatId) _newConversation();
                          setState(() {
                            if (id == _pdfId) _pdfId = 'pdf-$now';
                            if (id == _notesId) _notesId = 'notes-$now';
                            _showHistory = true;
                          });
                        },
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Container(
      decoration: BoxDecoration(
        color: BColors.surfaceContainerLow,
        border: Border(bottom: BorderSide(color: BColors.outlineSubtle)),
      ),
      padding: const EdgeInsets.symmetric(
        horizontal: BSpace.md,
        vertical: BSpace.xs,
      ),
      child: Row(
        children: [
          BToolbarButton(
            icon: Icons.arrow_back,
            onTap: () => Navigator.of(context).pop(),
            tooltip: 'Back',
            color: BColors.onSurfaceVariant,
            size: 34,
          ),
          const SizedBox(width: BSpace.xs),
          AxiomMascot(
            mood: _sending ? MascotMood.thinking : MascotMood.idle,
          ),
          const SizedBox(width: BSpace.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('AI Assistant', style: BTypography.title()),
                Text(
                  _contextLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: BTypography.bodySmallMuted(),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'Chats',
            onPressed: () {
              FocusScope.of(context).unfocus();
              setState(() => _showHistory = !_showHistory);
            },
            icon: const Icon(Icons.add_comment_outlined, size: 20),
            color: _showHistory ? BColors.primary : BColors.onSurfaceVariant,
          ),
        ],
      ),
    );
  }

  Widget _buildContextBanner() {
    return Container(
      width: double.infinity,
      color: BColors.accentPurpleSoft.withValues(alpha: 0.35),
      padding: const EdgeInsets.symmetric(
        horizontal: BSpace.lg,
        vertical: BSpace.xs,
      ),
      child: Text(
        _contextLabel,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: BTypography.labelSmall(color: BColors.primary90),
      ),
    );
  }

  Widget _buildEmpty() {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(BSpace.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const AxiomMascot(size: 110, mood: MascotMood.welcome),
            const SizedBox(height: BSpace.lg),
            Text('How can I help?', style: BTypography.headline()),
            const SizedBox(height: BSpace.xs),
            Text(
              'Ask about the page you are reading',
              textAlign: TextAlign.center,
              style: BTypography.bodySmallMuted(),
            ),
            const SizedBox(height: BSpace.lg),
            Wrap(
              spacing: BSpace.sm,
              runSpacing: BSpace.sm,
              alignment: WrapAlignment.center,
              children: [
                for (final name in const ['/summarize', '/keypoints', '/explain'])
                  OutlinedButton(
                    onPressed: _sending ? null : () => _runCommand(name),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: BColors.onSurface,
                      side: BorderSide(color: BColors.outlineSubtle),
                      padding: const EdgeInsets.all(BSpace.md),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(name),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  PopupMenuItem<String> _modeItem(String value, IconData icon, String label,
      {bool enabled = true}) {
    return PopupMenuItem<String>(
      value: value,
      enabled: enabled,
      child: Row(
        children: [
          Icon(icon,
              size: 22,
              color: value == _mode
                  ? BColors.primary
                  : BColors.onSurfaceVariant),
          const SizedBox(width: BSpace.md),
          Flexible(child: Text(label)),
        ],
      ),
    );
  }

  Widget _buildComposer() {
    const modes = {'general': 'AI Chat', 'search': 'Web Search', 'page': 'This Page'};
    return Container(
      margin: const EdgeInsets.all(BSpace.sm),
      padding: const EdgeInsets.all(BSpace.sm),
      decoration: BoxDecoration(
        color: BColors.surfaceContainerLow,
        border: Border.all(color: BColors.outlineSubtle),
        borderRadius: BorderRadius.circular(24),
      ),
      child: Column(
        children: [
          TextField(
            controller: _input,
            minLines: 1,
            maxLines: 4,
            textInputAction: TextInputAction.send,
            onSubmitted: (_) => _send(),
            enabled: !_sending,
            style: BTypography.bodySmall(),
            decoration: const InputDecoration(
              filled: false,
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              disabledBorder: InputBorder.none,
              contentPadding: EdgeInsets.symmetric(horizontal: BSpace.sm),
            ),
          ),
          Row(
            children: [
              PopupMenuButton<String>(
                tooltip: 'Chat mode',
                color: BColors.surfaceContainerHigh,
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16)),
                onSelected: (mode) {
                  if (mode == 'workspace') {
                    Navigator.of(context).push(MaterialPageRoute<void>(
                        builder: (_) => const WorkspacePage()));
                    return;
                  }
                  setState(() => _mode = mode);
                },
                itemBuilder: (_) => [
                  _modeItem(
                      'page',
                      Icons.description_outlined,
                      _hasPage
                          ? 'Current Page'
                          : 'Current Page (open a page first)',
                      enabled: _hasPage),
                  _modeItem('workspace', Icons.workspaces_outline, 'Workspace'),
                  _modeItem('search', Icons.public, 'Web Search'),
                  _modeItem('general', Icons.chat_bubble_outline, 'AI Chat'),
                ],
                child: Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: BSpace.md, vertical: BSpace.xs),
                  decoration: BoxDecoration(
                    color: BColors.accentPurpleSoft,
                    border: Border.all(
                        color: BColors.primary.withValues(alpha: 0.55)),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const AxiomMascot(size: 24, animate: false),
                      const SizedBox(width: BSpace.xs),
                      Text(modes[_mode] ?? 'AI Chat',
                          style: BTypography.bodySmall()),
                      const Icon(Icons.keyboard_arrow_up, size: 18),
                    ],
                  ),
                ),
              ),
              const Spacer(),
              IconButton.filled(
                tooltip: 'Send',
                style: IconButton.styleFrom(
                  backgroundColor: BColors.primary,
                  foregroundColor: BColors.onPrimary,
                ),
                onPressed: _sending ? null : () => _send(),
                icon: const Icon(Icons.arrow_upward, size: 22),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _runCommand(String text) async {
    final (command, arg) = parseCommand(text);
    if (command == null) return _hint('Unknown command: $text');
    if (command.name == 'newchat') {
      _input.clear();
      return _newConversation();
    }
    if (command.name == 'clear') {
      _input.clear();
      setState(_messages.clear);
      _persist();
      return;
    }
    final prompt = buildPrompt(command, arg, hasPage: _hasPage);
    if (prompt == null) {
      _input.text = '/${command.name} ';
      return _hint(command.name == 'translate'
          ? 'Type a language, then the text to translate'
          : 'Add some text after /${command.name}');
    }
    _input.clear();
    final mode = command.name == 'research'
        ? 'search'
        : (_hasPage && (arg.isEmpty || command.name == 'translate'))
        ? 'page'
        : null;
    await _send(prompt, mode);
  }

  void _hint(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  /// Tabs mentioned with @, keyed by the label inserted in the message.
  final Map<String, String> _mentions = {};

  Widget _buildMentionMenu() {
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: _input,
      builder: (context, value, _) {
        final match = RegExp(r'(^|\s)@([^@\s]*)$').firstMatch(value.text);
        if (match == null) return const SizedBox.shrink();
        final q = match[2]!.toLowerCase();
        final tabs = TabsManager.instance.tabs
            .where((t) =>
        t.url.startsWith('http') &&
            '${t.title} ${t.url}'.toLowerCase().contains(q))
            .toList();
        return ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 220),
          child: Material(
            color: BColors.surfaceContainerLow,
            child: ListView(
              shrinkWrap: true,
              children: [
                if (tabs.isEmpty)
                  const ListTile(dense: true, title: Text('No open web tabs')),
                for (final t in tabs)
                  ListTile(
                    dense: true,
                    leading: const Icon(Icons.tab_outlined, size: 20),
                    title: Text(t.title,
                        maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text(t.url,
                        maxLines: 1, overflow: TextOverflow.ellipsis),
                    onTap: () {
                      final label = t.title.length > 30
                          ? t.title.substring(0, 30)
                          : t.title;
                      _mentions[label] = t.url;
                      final start = value.text.lastIndexOf('@');
                      final next = '${value.text.substring(0, start)}@$label ';
                      _input.value = TextEditingValue(
                        text: next,
                        selection:
                        TextSelection.collapsed(offset: next.length),
                      );
                    },
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildCommandMenu() {
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: _input,
      builder: (context, value, _) {
        final matches = suggestCommands(value.text);
        if (matches.isEmpty) return const SizedBox.shrink();
        return ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 220),
          child: Material(
            color: BColors.surfaceContainerLow,
            child: ListView(
              shrinkWrap: true,
              children: [
                for (final c in matches)
                  ListTile(
                    dense: true,
                    leading: Icon(c.icon, size: 20, color: BColors.primary),
                    title: Text('/${c.name}', style: BTypography.bodySmall()),
                    subtitle: Text(c.description,
                        style: BTypography.bodySmallMuted()),
                    onTap: () {
                      if (c.template == null) {
                        _runCommand('/${c.name}');
                        return;
                      }
                      _input.value = TextEditingValue(
                        text: '/${c.name} ',
                        selection: TextSelection.collapsed(
                            offset: c.name.length + 2),
                      );
                    },
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  /// A reply in progress belongs to the open chat, so switching waits for it.
  bool _busyWithReply() {
    if (!_sending) return false;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Wait for the reply to finish')),
    );
    return true;
  }

  /// "New chat" starts a fresh session of the tab that is open.
  void _newSession() {
    final now = DateTime.now().microsecondsSinceEpoch;
    if (_tab == 0) return _newConversation();
    setState(() {
      if (_tab == 1) {
        _pdfId = 'pdf-$now';
      } else {
        _notesId = 'notes-$now';
      }
      _showHistory = false;
    });
  }

  void _newConversation() {
    if (_busyWithReply()) return;
    setState(() {
      _messages.clear();
      _conversationId = null;
      _chatId = '${DateTime.now().microsecondsSinceEpoch}';
      _showHistory = false;
      _tab = 0;
    });
  }

  void _openChat(SavedChat chat) {
    if (chat.kind != 'chat') {
      setState(() {
        if (chat.kind == 'pdf') {
          _pdfId = chat.id;
          _tab = 1;
        } else {
          _notesId = chat.id;
          _tab = 2;
        }
        _showHistory = false;
      });
      return;
    }
    if (_busyWithReply()) return;
    setState(() {
      _messages
        ..clear()
        ..addAll(chat.messages);
      _conversationId = chat.conversationId;
      _chatId = chat.id;
      _showHistory = false;
      _tab = 0;
    });
    _scrollToEnd();
  }

  void _openCitation(Citation citation) {
    final url = citation.url.trim();
    if (!(url.startsWith('http://') || url.startsWith('https://'))) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('This citation has no linkable source'),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    // Open the cited source as a regular browser tab on top of the chat.
    TabRouter.openWeb(context, url);
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message, required this.onOpenCitation});

  final ChatMessage message;
  final ValueChanged<Citation> onOpenCitation;

  @override
  Widget build(BuildContext context) {
    final isUser = message.isUser;
    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: BSpace.sm),
        padding: const EdgeInsets.symmetric(
          horizontal: BSpace.md,
          vertical: BSpace.sm + 2,
        ),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.82,
        ),
        decoration: BoxDecoration(
          color: isUser
              ? BColors.primary.withValues(alpha: 0.9)
              : BColors.surfaceContainerLow,
          border: isUser ? null : Border.all(color: BColors.outlineSubtle),
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16),
            topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(isUser ? 16 : 4),
            bottomRight: Radius.circular(isUser ? 4 : 16),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (isUser)
              SelectableText(
                message.content,
                style: BTypography.bodySmall(color: BColors.onPrimary),
              )
            else
              MarkdownView(message.content),
            if (message.citations.isNotEmpty) ...[
              const SizedBox(height: BSpace.sm),
              Divider(height: 1, color: BColors.outlineSubtle),
              const SizedBox(height: BSpace.xs),
              for (final citation in message.citations)
                _CitationRow(
                  citation: citation,
                  onTap: () => onOpenCitation(citation),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _CitationRow extends StatelessWidget {
  const _CitationRow({required this.citation, required this.onTap});

  final Citation citation;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final domain = citation.url
        .replaceFirst(RegExp(r'^https?://'), '')
        .split('/')
        .first;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: BColors.accentPurpleSoft.withValues(alpha: 0.63),
                borderRadius: BorderRadius.circular(6),
              ),
              child: Text(
                '[${citation.sourceId}]',
                style: BTypography.monoSmall(color: BColors.primary90),
              ),
            ),
            const SizedBox(width: BSpace.sm),
            Expanded(
              child: Text(
                citation.title.isEmpty ? domain : citation.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: BTypography.bodySmallMuted(),
              ),
            ),
            Icon(
              Icons.open_in_new,
              size: 14,
              color: BColors.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}

class _TypingIndicator extends StatelessWidget {
  const _TypingIndicator();

  @override
  Widget build(BuildContext context) {
    return const Align(
      alignment: Alignment.centerLeft,
      child: Padding(
        padding: EdgeInsets.all(BSpace.sm),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            AxiomMascot(size: 28, mood: MascotMood.thinking),
            SizedBox(width: BSpace.sm),
            _PulsingDots(),
          ],
        ),
      ),
    );
  }
}

class _PulsingDots extends StatefulWidget {
  const _PulsingDots();

  @override
  State<_PulsingDots> createState() => _PulsingDotsState();
}

class _PulsingDotsState extends State<_PulsingDots>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (var i = 0; i < 3; i++)
              Padding(
                padding: const EdgeInsets.only(right: 4),
                child: Opacity(
                  opacity:
                  0.35 +
                      0.65 *
                          math
                              .sin((i / 3 - _controller.value) * 2 * math.pi)
                              .abs(),
                  child: Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: BColors.primary,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _BackendNotice extends StatelessWidget {
  const _BackendNotice({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(BSpace.md, 0, BSpace.md, BSpace.xs),
      padding: const EdgeInsets.all(BSpace.md),
      decoration: BoxDecoration(
        color: BColors.surfaceContainerLow,
        border: Border.all(color: BColors.outlineSubtle),
        borderRadius: BRadius.md,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.cloud_off, size: 16, color: Color(0xFFFF9F6B)),
              const SizedBox(width: BSpace.sm),
              Text('AI backend unreachable', style: BTypography.labelSmall()),
            ],
          ),
          const SizedBox(height: BSpace.xs),
          Text(message, style: BTypography.bodySmallMuted()),
          const SizedBox(height: BSpace.sm),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh, size: 16),
              label: const Text('Retry connection'),
            ),
          ),
        ],
      ),
    );
  }
}