import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Where the backend base URL comes from, in priority order:
/// 1. --dart-define=API_URL=... (production / emulator 10.0.2.2)
/// 2. A value saved from the Settings screen (persisted, developer editable)
/// 3. Fallback default (emulator host mapping).
const _kDefaultApiUrl = String.fromEnvironment(
  'API_URL',
  defaultValue: 'http://10.0.2.2:8000',
);

class AppSettings extends ChangeNotifier {
  AppSettings._();

  static final AppSettings instance = AppSettings._();

  static const _settingsKey = 'axiom.settings.v1';

  // ---- General
  String startupMode = 'newTab'; // newTab | continue | specificPages
  String homepageUrl = 'browser://home';
  String newTabDestination = 'browserHome'; // browserHome | blank
  bool confirmQuit = false;
  bool preloadShortcuts = true;
  bool openExternalInBackground = false;
  bool spellCheck = true;
  String displayLanguage = 'English (United States)';

  // ---- Appearance
  String themeMode = 'dark'; // dark | light | system
  String accentColor = 'Terracotta';
  bool showBookmarkBarHints = true;
  bool compactTabCards = false;

  // ---- Search
  String searchEngine = 'google';
  bool aiSuggestionsInSearch = true;

  // ---- Privacy
  bool blockTrackers = true;
  bool httpsOnly = true;
  bool saveHistory = true;
  bool clearOnExit = false;
  bool doNotTrack = true;

  // ---- Downloads
  bool askWhereToSave = false;
  bool notifyWhenComplete = true;

  // ---- Shortcuts
  String newTabSearchFocus = 'addressBar'; // addressBar | aiSearch

  // ---- Backend
  String apiUrl = _kDefaultApiUrl;

  // ---- Text size (percent), applied to the whole app
  int textScale = 100;

  bool _loaded = false;
  bool get loaded => _loaded;

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_settingsKey);
    if (raw != null && raw.isNotEmpty) {
      try {
        final map = jsonDecode(raw) as Map<String, dynamic>;
        startupMode = map['startupMode'] as String? ?? startupMode;
        homepageUrl = map['homepageUrl'] as String? ?? homepageUrl;
        newTabDestination =
            map['newTabDestination'] as String? ?? newTabDestination;
        confirmQuit = map['confirmQuit'] as bool? ?? confirmQuit;
        preloadShortcuts = map['preloadShortcuts'] as bool? ?? preloadShortcuts;
        openExternalInBackground =
            map['openExternalInBackground'] as bool? ?? openExternalInBackground;
        spellCheck = map['spellCheck'] as bool? ?? spellCheck;
        displayLanguage = map['displayLanguage'] as String? ?? displayLanguage;
        themeMode = map['themeMode'] as String? ?? themeMode;
        accentColor = map['accentColor'] as String? ?? accentColor;
        showBookmarkBarHints =
            map['showBookmarkBarHints'] as bool? ?? showBookmarkBarHints;
        compactTabCards = map['compactTabCards'] as bool? ?? compactTabCards;
        searchEngine = map['searchEngine'] as String? ?? searchEngine;
        aiSuggestionsInSearch =
            map['aiSuggestionsInSearch'] as bool? ?? aiSuggestionsInSearch;
        blockTrackers = map['blockTrackers'] as bool? ?? blockTrackers;
        httpsOnly = map['httpsOnly'] as bool? ?? httpsOnly;
        saveHistory = map['saveHistory'] as bool? ?? saveHistory;
        clearOnExit = map['clearOnExit'] as bool? ?? clearOnExit;
        doNotTrack = map['doNotTrack'] as bool? ?? doNotTrack;
        askWhereToSave = map['askWhereToSave'] as bool? ?? askWhereToSave;
        notifyWhenComplete =
            map['notifyWhenComplete'] as bool? ?? notifyWhenComplete;
        newTabSearchFocus =
            map['newTabSearchFocus'] as String? ?? newTabSearchFocus;
        textScale = map['textScale'] as int? ?? textScale;
        apiUrl = map['apiUrl'] as String? ?? _kDefaultApiUrl;
      } catch (_) {
        // Corrupt settings fall back to defaults.
      }
    }
    _loaded = true;
    notifyListeners();
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_settingsKey, jsonEncode(toJson()));
    notifyListeners();
  }

  Map<String, dynamic> toJson() => {
    'startupMode': startupMode,
    'homepageUrl': homepageUrl,
    'newTabDestination': newTabDestination,
    'confirmQuit': confirmQuit,
    'preloadShortcuts': preloadShortcuts,
    'openExternalInBackground': openExternalInBackground,
    'spellCheck': spellCheck,
    'displayLanguage': displayLanguage,
    'themeMode': themeMode,
    'accentColor': accentColor,
    'showBookmarkBarHints': showBookmarkBarHints,
    'compactTabCards': compactTabCards,
    'searchEngine': searchEngine,
    'aiSuggestionsInSearch': aiSuggestionsInSearch,
    'blockTrackers': blockTrackers,
    'httpsOnly': httpsOnly,
    'saveHistory': saveHistory,
    'clearOnExit': clearOnExit,
    'doNotTrack': doNotTrack,
    'askWhereToSave': askWhereToSave,
    'notifyWhenComplete': notifyWhenComplete,
    'newTabSearchFocus': newTabSearchFocus,
    'apiUrl': apiUrl,
    'textScale': textScale,
  };

  /// Restores every preference except the backend address.
  Future<void> resetToDefaults() {
    final d = AppSettings._();
    return update((s) {
      s.startupMode = d.startupMode;
      s.homepageUrl = d.homepageUrl;
      s.newTabDestination = d.newTabDestination;
      s.confirmQuit = d.confirmQuit;
      s.preloadShortcuts = d.preloadShortcuts;
      s.openExternalInBackground = d.openExternalInBackground;
      s.spellCheck = d.spellCheck;
      s.displayLanguage = d.displayLanguage;
      s.themeMode = d.themeMode;
      s.accentColor = d.accentColor;
      s.showBookmarkBarHints = d.showBookmarkBarHints;
      s.compactTabCards = d.compactTabCards;
      s.searchEngine = d.searchEngine;
      s.aiSuggestionsInSearch = d.aiSuggestionsInSearch;
      s.blockTrackers = d.blockTrackers;
      s.httpsOnly = d.httpsOnly;
      s.saveHistory = d.saveHistory;
      s.clearOnExit = d.clearOnExit;
      s.doNotTrack = d.doNotTrack;
      s.askWhereToSave = d.askWhereToSave;
      s.notifyWhenComplete = d.notifyWhenComplete;
      s.newTabSearchFocus = d.newTabSearchFocus;
    });
  }

  Future<void> update(void Function(AppSettings settings) mutate) async {
    mutate(this);
    await _save();
  }

  // ---- derived helpers

  Brightness brightnessFor(BuildContext context) {
    return switch (themeMode) {
      'light' => Brightness.light,
      'system' => MediaQuery.platformBrightnessOf(context),
      _ => Brightness.dark,
    };
  }

  Uri searchUrlFor(String query) {
    final encoded = Uri.encodeComponent(query);
    return switch (searchEngine) {
      'duckduckgo' => Uri.parse('https://duckduckgo.com/?q=$encoded'),
      'bing' => Uri.parse('https://www.bing.com/search?q=$encoded'),
      'brave' => Uri.parse('https://search.brave.com/search?q=$encoded'),
      _ => Uri.parse('https://www.google.com/search?q=$encoded'),
    };
  }
}

/// HTTP client for the Axiom backend (FastAPI on port 8000).
///
/// Endpoints used (from the web app contract):
/// - POST /chat               { mode, message, context? }  -> answer + citations
/// - GET  /conversations      -> [{ id, title, messages }]
/// - POST /conversations      { title }                     -> conversation
/// - DELETE /conversations/{id}
/// - POST /conversations/{id}/messages
class AxiomApi {
  AxiomApi._();

  static final AxiomApi instance = AxiomApi._();

  Dio? _dio;
  bool backendAvailable = false;

  Dio get _client {
    _dio ??= Dio(BaseOptions(
      baseUrl: AppSettings.instance.apiUrl,
      connectTimeout: const Duration(seconds: 6),
      receiveTimeout: const Duration(seconds: 60),
      headers: {'Content-Type': 'application/json'},
    ));
    return _dio!;
  }

  void reset() {
    _dio?.close();
    _dio = null;
    backendAvailable = false;
  }

  /// Quick reachability probe used before the first chat call and in Settings.
  /// Accepts any 2xx-4xx response: we only care that a server answered.
  Future<bool> checkHealth() async {
    final options = Options(
      receiveTimeout: const Duration(seconds: 4),
      validateStatus: (status) => status != null && status < 500,
    );
    try {
      await _client.get<dynamic>('/health', options: options);
      backendAvailable = true;
      return true;
    } catch (_) {
      // /health may not exist in every build; try /docs before giving up.
      try {
        await _client.get<dynamic>('/docs', options: options);
        backendAvailable = true;
        return true;
      } catch (_) {
        backendAvailable = false;
        return false;
      }
    }
  }

  Future<ChatAnswer> sendChat({
    required String message,
    required String mode, // 'page' | 'search' | 'general'
    String? pageContext,
    String? conversationId,
  }) async {
    try {
      final response = await _client.post<Map<String, dynamic>>(
        '/chat',
        data: {
          'mode': mode,
          'message': message,
          if (pageContext != null) 'context': pageContext,
          if (conversationId != null) 'conversation_id': conversationId,
        },
      );
      final data = response.data ?? const <String, dynamic>{};
      return ChatAnswer.fromJson(data);
    } on DioException catch (error) {
      // Network / timeout / 5xx: report to the UI in a user-readable form.
      final reason = switch (error.type) {
        DioExceptionType.connectionTimeout ||
        DioExceptionType.sendTimeout ||
        DioExceptionType.receiveTimeout => 'The AI backend timed out.',
        DioExceptionType.connectionError => 'Could not reach the AI backend.',
        _ => 'The AI backend returned an error (${error.response?.statusCode ?? error.type.name}).',
      };
      throw AiUnavailableException(reason);
    }
  }

  Future<List<ChatConversation>> listConversations() async {
    final response = await _client.get<List<dynamic>>('/conversations');
    final items = response.data ?? const [];
    return [
      for (final item in items)
        if (item is Map<String, dynamic>)
          ChatConversation.fromJson(item),
    ];
  }

  Future<void> createConversation(String title) async {
    await _client.post('/conversations', data: {'title': title});
  }

  Future<void> deleteConversation(String id) async {
    await _client.delete('/conversations/$id');
  }

  Future<void> addMessage(String conversationId, ChatMessage message) async {
    await _client.post('/conversations/$conversationId/messages', data: {
      'role': message.role,
      'content': message.content,
      if (message.citations.isNotEmpty)
        'citations': [for (final c in message.citations) c.toJson()],
    });
  }
}

class AiUnavailableException implements Exception {
  const AiUnavailableException(this.message);
  final String message;

  @override
  String toString() => message;
}

class Citation {
  const Citation({
    required this.sourceId,
    required this.title,
    required this.url,
    this.snippet = '',
  });

  final String sourceId;
  final String title;
  final String url;
  final String snippet;

  factory Citation.fromJson(Map<String, dynamic> map) => Citation(
    sourceId: map['source_id']?.toString() ??
        map['sourceId']?.toString() ??
        map['id']?.toString() ??
        'src',
    title: map['title']?.toString() ?? 'Source',
    url: map['url']?.toString() ?? '',
    snippet: map['snippet']?.toString() ?? map['content']?.toString() ?? '',
  );

  Map<String, dynamic> toJson() => {
    'source_id': sourceId,
    'title': title,
    'url': url,
    'snippet': snippet,
  };
}

class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.role,
    required this.content,
    this.citations = const [],
    this.timestamp,
  });

  final String id;
  final String role; // 'user' | 'assistant'
  final String content;
  final List<Citation> citations;
  final DateTime? timestamp;

  bool get isUser => role == 'user';

  factory ChatMessage.fromJson(Map<String, dynamic> map) => ChatMessage(
    id: map['id']?.toString() ?? 'msg-${DateTime.now().microsecondsSinceEpoch}',
    role: map['role']?.toString() ?? 'assistant',
    content: map['content']?.toString() ?? map['answer']?.toString() ?? '',
    citations: [
      for (final c in (map['citations'] as List<dynamic>? ?? const []))
        if (c is Map<String, dynamic>) Citation.fromJson(c),
    ],
    timestamp: map['timestamp'] != null
        ? DateTime.tryParse(map['timestamp'].toString())
        : null,
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'role': role,
    'content': content,
    'citations': [for (final c in citations) c.toJson()],
  };
}

class ChatAnswer {
  const ChatAnswer({required this.message, required this.conversationId});

  final ChatMessage message;
  final String? conversationId;

  factory ChatAnswer.fromJson(Map<String, dynamic> map) {
    final content = map['answer']?.toString() ??
        map['response']?.toString() ??
        map['message']?.toString() ??
        '';
    final citationsRaw = map['citations'] as List<dynamic>? ?? const [];
    return ChatAnswer(
      message: ChatMessage(
        id: map['message_id']?.toString() ?? 'a-${DateTime.now().microsecondsSinceEpoch}',
        role: 'assistant',
        content: content,
        citations: [
          for (final c in citationsRaw)
            if (c is Map<String, dynamic>) Citation.fromJson(c),
        ],
      ),
      conversationId: map['conversation_id']?.toString(),
    );
  }
}

class ChatConversation {
  const ChatConversation({
    required this.id,
    required this.title,
    required this.messages,
  });

  final String id;
  final String title;
  final List<ChatMessage> messages;

  factory ChatConversation.fromJson(Map<String, dynamic> map) =>
      ChatConversation(
        id: map['id']?.toString() ?? map['conversation_id']?.toString() ?? '',
        title: map['title']?.toString() ?? 'Conversation',
        messages: [
          for (final m in (map['messages'] as List<dynamic>? ?? const []))
            if (m is Map<String, dynamic>) ChatMessage.fromJson(m),
        ],
      );
}