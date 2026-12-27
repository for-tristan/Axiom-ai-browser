import 'package:dio/dio.dart';

import 'app_settings.dart';

/// A source cited by the AI answer, e.g. "[1] Wikipedia".
class Citation {
  const Citation({
    required this.sourceId,
    required this.title,
    required this.url,
  });

  final int sourceId;
  final String title;
  final String url;

  factory Citation.fromJson(Map<String, dynamic> json) {
    return Citation(
      sourceId: (json['number'] as num?)?.toInt() ?? 0,
      title: (json['title'] ?? '').toString(),
      url: (json['url'] ?? '').toString(),
    );
  }
}

class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.role,
    required this.content,
    required this.timestamp,
    this.citations = const <Citation>[],
  });

  final String id;

  /// 'user' or 'assistant'.
  final String role;
  final String content;
  final DateTime timestamp;
  final List<Citation> citations;

  bool get isUser => role == 'user';
}

class ChatAnswer {
  const ChatAnswer({required this.conversationId, required this.message});

  final String conversationId;
  final ChatMessage message;
}

/// Thrown when the Axiom FastAPI backend cannot be reached or fails.
class AiUnavailableException implements Exception {
  const AiUnavailableException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Thin client for the Axiom FastAPI backend (`backend/api`).
///
///   GET  /health
///   POST /chat   { question, page_url, page_title, page_content, mode }
class AxiomApi {
  AxiomApi._();

  static final AxiomApi instance = AxiomApi._();

  Dio? _dio;
  String _dioBase = '';

  String get _baseUrl {
    var url = AppSettings.instance.apiUrl.trim();
    while (url.endsWith('/')) {
      url = url.substring(0, url.length - 1);
    }
    return url;
  }

  Dio get _client {
    final base = _baseUrl;
    final existing = _dio;
    if (existing != null && _dioBase == base) return existing;
    existing?.close(force: true);
    final created = Dio(
      BaseOptions(
        baseUrl: base,
        connectTimeout: const Duration(seconds: 8),
        sendTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 120),
        headers: const {'Content-Type': 'application/json'},
      ),
    );
    _dio = created;
    _dioBase = base;
    return created;
  }

  /// Drops the cached client. Call after the backend address changes.
  void reset() {
    _dio?.close(force: true);
    _dio = null;
    _dioBase = '';
  }

  Future<bool> checkHealth() async {
    try {
      final response = await _client.get<dynamic>(
        '/health',
        options: Options(
          sendTimeout: const Duration(seconds: 5),
          receiveTimeout: const Duration(seconds: 5),
        ),
      );
      return response.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  static String _backendMode(String mode) {
    return switch (mode) {
      'page' => 'page',
      'search' => 'web',
      _ => 'ai',
    };
  }

  Future<ChatAnswer> sendChat({
    required String message,
    String mode = 'general',
    String? pageContext,
    String? pageUrl,
    String? pageTitle,
    String? conversationId,
  }) async {
    final body = <String, dynamic>{
      'question': message,
      'mode': _backendMode(mode),
      if (pageUrl != null && pageUrl.isNotEmpty) 'page_url': pageUrl,
      if (pageTitle != null && pageTitle.isNotEmpty) 'page_title': pageTitle,
      if (pageContext != null && pageContext.isNotEmpty)
        'page_content': pageContext,
    };

    try {
      final response = await _client.post<dynamic>('/chat', data: body);
      final data = response.data;
      if (data is! Map) {
        throw const AiUnavailableException(
          'The Axiom backend returned an unexpected response.',
        );
      }
      final json = Map<String, dynamic>.from(data);
      final rawCitations = json['citations'];
      final citations = <Citation>[
        if (rawCitations is List)
          for (final item in rawCitations)
            if (item is Map) Citation.fromJson(Map<String, dynamic>.from(item)),
      ];
      final now = DateTime.now();
      final answer = (json['answer'] ?? '').toString().trim();
      return ChatAnswer(
        conversationId:
        conversationId ?? 'c-${now.microsecondsSinceEpoch}',
        message: ChatMessage(
          id: 'a-${now.microsecondsSinceEpoch}',
          role: 'assistant',
          content: answer.isEmpty ? "I couldn't generate an answer." : answer,
          timestamp: now,
          citations: citations,
        ),
      );
    } on AiUnavailableException {
      rethrow;
    } on DioException catch (error) {
      throw AiUnavailableException(_describe(error));
    } catch (error) {
      throw AiUnavailableException('Unexpected error: $error');
    }
  }

  String _describe(DioException error) {
    switch (error.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
        return 'Cannot reach the Axiom backend at $_baseUrl.\n'
            'Start the FastAPI server, or update the API address in '
            'Settings → General → AI backend.';
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return 'The Axiom backend took too long to answer. Try again.';
      case DioExceptionType.badResponse:
        final data = error.response?.data;
        final detail = data is Map ? data['detail'] : null;
        final code = error.response?.statusCode;
        return detail != null
            ? 'Backend error ($code): $detail'
            : 'Backend error ($code).';
      default:
        return 'Request failed: ${error.message ?? error.type.name}';
    }
  }
}
