import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'axiom_api.dart';
import 'theme.dart';

class SavedChat {
  SavedChat({
    required this.id,
    required this.title,
    required this.messages,
    this.conversationId,
    this.kind = 'chat',
    this.docId,
  });

  final String id;
  String title;
  List<ChatMessage> messages;
  String? conversationId;

  /// 'chat', 'pdf' or 'notes'.
  final String kind;

  /// Backend id of the PDF, for PDF chats.
  final String? docId;

  Map<String, dynamic> toJson() => {
    'id': id,
    'title': title,
    'conversationId': conversationId,
    'kind': kind,
    'docId': docId,
    'messages': [
      for (final m in messages)
        {
          'id': m.id,
          'role': m.role,
          'content': m.content,
          'time': m.timestamp.toIso8601String(),
          'citations': [
            for (final c in m.citations)
              {'sourceId': c.sourceId, 'title': c.title, 'url': c.url},
          ],
        },
    ],
  };

  static SavedChat fromJson(Map<String, dynamic> json) => SavedChat(
    id: json['id'] as String,
    title: json['title'] as String,
    conversationId: json['conversationId'] as String?,
    kind: json['kind'] as String? ?? 'chat',
    docId: json['docId'] as String?,
    messages: [
      for (final m in json['messages'] as List)
        ChatMessage(
          id: m['id'] as String,
          role: m['role'] as String,
          content: m['content'] as String,
          timestamp: DateTime.parse(m['time'] as String),
          citations: [
            for (final c in m['citations'] as List)
              Citation(
                sourceId: c['sourceId'] as int,
                title: c['title'] as String,
                url: c['url'] as String,
              ),
          ],
        ),
    ],
  );
}

/// Saved AI chats on this device, newest first.
class ChatHistory extends ChangeNotifier {
  ChatHistory._() {
    _load();
  }

  static final ChatHistory instance = ChatHistory._();
  static const _key = 'ai_chats';

  final List<SavedChat> chats = [];
  late final Future<void> _ready;
  bool _started = false;

  void _load() {
    if (_started) return;
    _started = true;
    _ready = () async {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw != null) {
        try {
          chats.addAll([
            for (final c in jsonDecode(raw) as List)
              SavedChat.fromJson(c as Map<String, dynamic>),
          ]);
        } catch (e) {
          debugPrint('Could not read saved chats: $e');
        }
      }
      notifyListeners();
    }();
  }

  Future<void> _write() async {
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _key,
      jsonEncode([for (final c in chats) c.toJson()]),
    );
  }

  Future<void> save(
      String id,
      List<ChatMessage> messages,
      String? conversationId, {
        String kind = 'chat',
        String? title,
        String? docId,
      }) async {
    await _ready;
    final index = chats.indexWhere((c) => c.id == id);
    final old = index < 0 ? null : chats.removeAt(index);
    // A PDF chat is kept as soon as the file is indexed.
    if (messages.isNotEmpty || docId != null) {
      final first = title ??
          messages.first.content.replaceAll('\n', ' ').trim();
      chats.insert(
        0,
        SavedChat(
          id: id,
          title: old?.title ??
              (first.length > 40 ? '${first.substring(0, 40)}...' : first),
          messages: List.of(messages),
          conversationId: conversationId,
          kind: kind,
          docId: docId,
        ),
      );
    }
    await _write();
  }

  SavedChat? find(String id) {
    for (final c in chats) {
      if (c.id == id) return c;
    }
    return null;
  }

  Future<void> rename(String id, String title) async {
    for (final c in chats) {
      if (c.id == id) c.title = title;
    }
    await _write();
  }

  Future<void> delete(String id) async {
    chats.removeWhere((c) => c.id == id);
    await _write();
  }
}

/// "New chat" and the list of recent chats. Long press renames or deletes.
class ChatHistoryPanel extends StatelessWidget {
  const ChatHistoryPanel({
    super.key,
    required this.currentIds,
    required this.onNew,
    required this.onOpen,
    required this.onDeleted,
  });

  final Set<String> currentIds;
  final VoidCallback onNew;
  final ValueChanged<SavedChat> onOpen;
  final ValueChanged<String> onDeleted;

  Future<void> _options(BuildContext context, SavedChat chat) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.edit_outlined),
              title: const Text('Rename'),
              onTap: () => Navigator.of(sheet).pop('rename'),
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline),
              title: const Text('Delete chat'),
              onTap: () => Navigator.of(sheet).pop('delete'),
            ),
          ],
        ),
      ),
    );
    if (!context.mounted) return;
    if (action == 'delete') {
      await ChatHistory.instance.delete(chat.id);
      onDeleted(chat.id);
    } else if (action == 'rename') {
      var title = chat.title;
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: const Text('Rename chat'),
          content: TextFormField(
            initialValue: title,
            autofocus: true,
            onChanged: (value) => title = value,
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(false),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(true),
              child: const Text('Save'),
            ),
          ],
        ),
      );
      if (ok == true && title.trim().isNotEmpty) {
        await ChatHistory.instance.rename(chat.id, title.trim());
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: BColors.surface,
      child: ListenableBuilder(
        listenable: ChatHistory.instance,
        builder: (context, _) {
          final chats = ChatHistory.instance.chats;
          return ListView(
            padding: const EdgeInsets.all(BSpace.md),
            children: [
              ListTile(
                leading: Icon(Icons.add, color: BColors.primary),
                title: const Text('New chat'),
                onTap: onNew,
              ),
              const Divider(),
              Padding(
                padding: const EdgeInsets.all(BSpace.sm),
                child: Text('Recent', style: BTypography.bodySmallMuted()),
              ),
              for (final section in const {
                'chat': 'AI Chat',
                'pdf': 'PDF Chat',
                'notes': 'AI Notes',
              }.entries)
                ExpansionTile(
                  key: PageStorageKey(section.key),
                  title: Text(section.value),
                  shape: const Border(),
                  children: [
                    if (!chats.any((c) => c.kind == section.key))
                      const ListTile(title: Text('Nothing saved yet.')),
                    for (final chat
                    in chats.where((c) => c.kind == section.key))
                      ListTile(
                        selected: currentIds.contains(chat.id),
                        leading:
                        const Icon(Icons.chat_bubble_outline, size: 20),
                        title: Text(
                          chat.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        onTap: () => onOpen(chat),
                        onLongPress: () => _options(context, chat),
                      ),
                  ],
                ),
            ],
          );
        },
      ),
    );
  }
}