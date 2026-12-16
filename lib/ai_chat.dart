import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'app_settings.dart'
    hide AiUnavailableException, AxiomApi, ChatMessage, Citation;
import 'axiom_api.dart';
import 'tabs_manager.dart';
import 'theme.dart';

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
  String? _conversationId;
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

  Future<void> _send([String? override]) async {
    final text = (override ?? _input.text).trim();
    if (text.isEmpty || _sending) return;
    _input.clear();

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
    _scrollToEnd();

    try {
      final answer = await AxiomApi.instance.sendChat(
        message: text,
        mode: _mode,
        pageContext: widget.pageContext,
        pageUrl: widget.pageUrl,
        pageTitle: widget.pageTitle ?? widget.pageContextTitle,
        conversationId: _conversationId,
      );
      if (!mounted) return;
      _conversationId ??= answer.conversationId;
      setState(() {
        _messages.add(answer.message);
        _backendAvailable = true;
        _unavailableReason = null;
      });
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
            _buildComposer(),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Container(
      decoration: const BoxDecoration(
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
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: BColors.accentPurpleSoft.withValues(alpha: 0.78),
              border: Border.all(
                color: BColors.primary.withValues(alpha: 0.55),
              ),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(
              Icons.auto_awesome,
              size: 18,
              color: BColors.primary,
            ),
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
            tooltip: 'New conversation',
            onPressed: _newConversation,
            icon: const Icon(Icons.add_comment_outlined, size: 20),
            color: BColors.onSurfaceVariant,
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
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(
                color: BColors.surfaceContainerLow,
                border: Border.all(color: BColors.outlineSubtle),
                borderRadius: BorderRadius.circular(20),
              ),
              child: const Icon(
                Icons.auto_awesome,
                size: 32,
                color: BColors.primary,
              ),
            ),
            const SizedBox(height: BSpace.lg),
            Text('How can I help?', style: BTypography.headline()),
            const SizedBox(height: BSpace.xs),
            Text(
              'Ask about the page you are reading, or anything else.\n'
                  'Answers come with citations from your sources.',
              textAlign: TextAlign.center,
              style: BTypography.bodySmallMuted(),
            ),
            const SizedBox(height: BSpace.lg),
            Wrap(
              spacing: BSpace.sm,
              runSpacing: BSpace.sm,
              alignment: WrapAlignment.center,
              children: [
                for (final suggestion in const [
                  'Summarize this page',
                  'Explain the key terms',
                  'What does this page say about RAG?',
                ])
                  ActionChip(
                    label: Text(suggestion),
                    onPressed: () => _send(suggestion),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildComposer() {
    return Container(
      decoration: const BoxDecoration(
        color: BColors.surfaceContainerLow,
        border: Border(top: BorderSide(color: BColors.outlineSubtle)),
      ),
      padding: const EdgeInsets.fromLTRB(
        BSpace.md,
        BSpace.sm,
        BSpace.md,
        BSpace.sm,
      ),
      child: Row(
        children: [
          Expanded(
            child: Container(
              height: 44,
              padding: const EdgeInsets.symmetric(horizontal: BSpace.md),
              decoration: BoxDecoration(
                color: BColors.surface,
                border: Border.all(color: BColors.outlineSubtle),
                borderRadius: BorderRadius.circular(999),
              ),
              child: TextField(
                controller: _input,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _send(),
                enabled: !_sending,
                style: BTypography.bodySmall(),
                decoration: const InputDecoration(
                  isDense: true,
                  filled: false,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                  contentPadding: EdgeInsets.zero,
                  hintText: 'Ask AI or search anything...',
                ),
              ),
            ),
          ),
          const SizedBox(width: BSpace.sm),
          Container(
            width: 44,
            height: 44,
            decoration: const BoxDecoration(
              color: BColors.primary,
              shape: BoxShape.circle,
            ),
            child: IconButton(
              padding: EdgeInsets.zero,
              onPressed: _sending ? null : () => _send(),
              icon: const Icon(
                Icons.arrow_upward,
                size: 20,
                color: BColors.onPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _newConversation() {
    setState(() {
      _messages.clear();
      _conversationId = null;
    });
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
            SelectableText(
              message.content,
              style: BTypography.bodySmall(
                color: isUser ? BColors.onPrimary : BColors.onSurface,
              ),
            ),
            if (message.citations.isNotEmpty) ...[
              const SizedBox(height: BSpace.sm),
              const Divider(height: 1, color: BColors.outlineSubtle),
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
            const Icon(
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
      child: Padding(padding: EdgeInsets.all(BSpace.sm), child: _PulsingDots()),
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
                    decoration: const BoxDecoration(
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