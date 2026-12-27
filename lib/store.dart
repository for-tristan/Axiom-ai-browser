import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'data.dart';

class Shortcut {
  const Shortcut({
    required this.id,
    required this.title,
    required this.url,
    required this.icon,
  });

  final String id;
  final String title;
  final String url;
  final String icon;
}

class AppStore extends ChangeNotifier {
  AppStore._();

  static final AppStore instance = AppStore._();

  static const _bookmarksKey = 'axiom.bookmarks.v1';
  static const _historyKey = 'axiom.history.v1';
  static const _downloadsKey = 'axiom.downloads.v1';
  // Old key: only custom shortcuts. Kept for migration.
  static const _shortcutsKey = 'axiom.shortcuts.v1';
  // New key: ALL shortcuts (defaults + custom), so any of them can be edited/deleted.
  static const _allShortcutsKey = 'axiom.shortcuts.v2';

  List<Bookmark> _bookmarks = <Bookmark>[];
  List<HistoryEntry> _history = <HistoryEntry>[];
  List<Download> _downloads = <Download>[];
  List<Shortcut> _shortcuts = List<Shortcut>.of(_defaultShortcuts);

  bool _loaded = false;

  List<Bookmark> get bookmarks => List.unmodifiable(_bookmarks);
  List<HistoryEntry> get history => List.unmodifiable(_history);
  List<Download> get downloads => List.unmodifiable(_downloads);
  List<Shortcut> get shortcuts => List.unmodifiable(_shortcuts);

  bool get loaded => _loaded;

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    _bookmarks = _decodeBookmarks(prefs.getString(_bookmarksKey));
    _history = _decodeHistory(prefs.getString(_historyKey));
    _downloads = _decodeDownloads(prefs.getString(_downloadsKey));

    final storedAll = prefs.getString(_allShortcutsKey);
    if (storedAll != null) {
      _shortcuts = _decodeShortcuts(storedAll);
    } else {
      _shortcuts = [
        ..._defaultShortcuts,
        ..._decodeShortcuts(prefs.getString(_shortcutsKey)),
      ];
    }
    _loaded = true;
    notifyListeners();
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _bookmarksKey,
      jsonEncode(_bookmarks.map((b) => b.toJson()).toList()),
    );
    await prefs.setString(
      _historyKey,
      jsonEncode(_history.map((h) => h.toJson()).toList()),
    );
    await prefs.setString(
      _downloadsKey,
      jsonEncode(_downloads.map((d) => d.toJson()).toList()),
    );
    await prefs.setString(
      _allShortcutsKey,
      jsonEncode(_shortcuts.map((s) => s.toJson()).toList()),
    );
    notifyListeners();
  }

  // ---------------------------------------------------------------- bookmarks

  Bookmark? bookmarkByUrl(String url) {
    for (final bookmark in _bookmarks) {
      if (bookmark.url == url) return bookmark;
    }
    return null;
  }

  bool isBookmarked(String url) => bookmarkByUrl(url) != null;

  Future<void> addBookmark(Bookmark bookmark) async {
    _bookmarks.removeWhere((b) => b.id == bookmark.id || b.url == bookmark.url);
    _bookmarks.insert(0, bookmark);
    await _save();
  }

  Future<void> deleteBookmarks(Iterable<String> ids) async {
    final idsToDelete = ids.toSet();
    _bookmarks.removeWhere((b) => idsToDelete.contains(b.id));
    await _save();
  }

  Future<void> moveBookmarks(Iterable<String> ids, String folder) async {
    final idsToMove = ids.toSet();
    _bookmarks = [
      for (final bookmark in _bookmarks)
        bookmark.folder == folder || !idsToMove.contains(bookmark.id)
            ? bookmark
            : bookmark.copyWith(folder: folder),
    ];
    await _save();
  }

  // ------------------------------------------------------------------ history

  Future<void> recordHistory(String title, String url) async {
    final parsed = Uri.tryParse(url);
    if (parsed == null ||
        (parsed.scheme != 'http' && parsed.scheme != 'https')) {
      return;
    }

    final trimmedTitle = title.trim().isEmpty
        ? _fallbackTitle(url)
        : title.trim();
    _history.insert(
      0,
      HistoryEntry(
        id: 'h-${DateTime.now().microsecondsSinceEpoch}',
        title: trimmedTitle,
        url: url,
        timestamp: DateTime.now(),
        visits: 1,
        icon: _iconForUrl(url),
      ),
    );
    if (_history.length > 500) {
      _history.removeRange(500, _history.length);
    }
    await _save();
  }

  Future<void> deleteHistory(Iterable<String> ids) async {
    final idsToDelete = ids.toSet();
    _history.removeWhere((entry) => idsToDelete.contains(entry.id));
    await _save();
  }

  /// Removes EVERY visit of the given URLs (the History page groups visits
  /// by URL, so deleting a row must delete all of its visits).
  Future<void> deleteHistoryByUrls(Iterable<String> urls) async {
    final urlsToDelete = urls.toSet();
    _history.removeWhere((entry) => urlsToDelete.contains(entry.url));
    await _save();
  }

  Future<void> clearHistory() async {
    _history = <HistoryEntry>[];
    await _save();
  }

  // ---------------------------------------------------------------- downloads

  Future<void> addDownload(Download download) async {
    _downloads.insert(0, download);
    await _save();
  }

  Future<void> updateDownload(Download download) async {
    final index = _downloads.indexWhere((d) => d.id == download.id);
    if (index < 0) return;
    _downloads[index] = download;
    await _save();
  }

  Future<void> deleteDownload(String id) async {
    _downloads.removeWhere((d) => d.id == id);
    await _save();
  }

  Future<void> clearDownloads() async {
    _downloads = <Download>[];
    await _save();
  }

  // --------------------------------------------------------------- shortcuts

  Future<void> addShortcut(Shortcut shortcut) async {
    _shortcuts.removeWhere((s) => s.url == shortcut.url);
    _shortcuts.add(shortcut);
    await _save();
  }

  Future<void> updateShortcut(
      String id, {
        required String title,
        required String url,
      }) async {
    final index = _shortcuts.indexWhere((s) => s.id == id);
    if (index < 0) return;
    final old = _shortcuts[index];
    _shortcuts[index] = Shortcut(
      id: old.id,
      title: title,
      url: url,
      icon: old.icon,
    );
    await _save();
  }

  Future<void> deleteShortcut(String id) async {
    _shortcuts.removeWhere((s) => s.id == id);
    await _save();
  }

  Future<void> clearShortcuts() async {
    _shortcuts = List<Shortcut>.of(_defaultShortcuts);
    await _save();
  }

  // ------------------------------------------------------------------- all

  Future<void> clearAll() async {
    _bookmarks = <Bookmark>[];
    _history = <HistoryEntry>[];
    _downloads = <Download>[];
    await _save();
  }

  static List<Shortcut> get _defaultShortcuts => const [
    Shortcut(
      id: 'default-github',
      title: 'GitHub',
      url: 'https://github.com',
      icon: 'code',
    ),
    Shortcut(
      id: 'default-youtube',
      title: 'YouTube',
      url: 'https://www.youtube.com',
      icon: 'play',
    ),
    Shortcut(
      id: 'default-gmail',
      title: 'Gmail',
      url: 'https://mail.google.com',
      icon: 'mail',
    ),
    Shortcut(
      id: 'default-reddit',
      title: 'Reddit',
      url: 'https://www.reddit.com',
      icon: 'reddit',
    ),
  ];
}

extension BookmarkJson on Bookmark {
  Map<String, dynamic> toJson() => {
    'id': id,
    'title': title,
    'url': url,
    'domain': domain,
    'folder': folder,
    'savedAt': savedAt.toIso8601String(),
    'icon': icon,
  };
}

extension HistoryEntryJson on HistoryEntry {
  Map<String, dynamic> toJson() => {
    'id': id,
    'title': title,
    'url': url,
    'timestamp': timestamp.toIso8601String(),
    'visits': visits,
    'icon': icon,
  };
}

extension DownloadJson on Download {
  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'type': type,
    'icon': icon,
    'url': url,
    'status': status,
    'savedAt': savedAt.toIso8601String(),
    'totalBytes': totalBytes,
    'downloadedBytes': downloadedBytes,
    'progress': progress,
    'speed': speed,
    'remaining': remaining,
    'filePath': filePath,
    'error': error,
  };
}

extension ShortcutJson on Shortcut {
  Map<String, dynamic> toJson() => {
    'id': id,
    'title': title,
    'url': url,
    'icon': icon,
  };
}

List<Bookmark> _decodeBookmarks(String? raw) {
  if (raw == null || raw.isEmpty) return <Bookmark>[];
  try {
    final decoded = jsonDecode(raw) as List<dynamic>;
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(BookmarkFromJson.fromMap)
        .toList();
  } catch (_) {
    return <Bookmark>[];
  }
}

List<HistoryEntry> _decodeHistory(String? raw) {
  if (raw == null || raw.isEmpty) return <HistoryEntry>[];
  try {
    final decoded = jsonDecode(raw) as List<dynamic>;
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(HistoryEntryFromJson.fromMap)
        .toList();
  } catch (_) {
    return <HistoryEntry>[];
  }
}

List<Download> _decodeDownloads(String? raw) {
  if (raw == null || raw.isEmpty) return <Download>[];
  try {
    final decoded = jsonDecode(raw) as List<dynamic>;
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(DownloadFromJson.fromMap)
        .toList();
  } catch (_) {
    return <Download>[];
  }
}

List<Shortcut> _decodeShortcuts(String? raw) {
  if (raw == null || raw.isEmpty) return <Shortcut>[];
  try {
    final decoded = jsonDecode(raw) as List<dynamic>;
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(ShortcutFromJson.fromMap)
        .toList();
  } catch (_) {
    return <Shortcut>[];
  }
}

class BookmarkFromJson {
  const BookmarkFromJson();

  static Bookmark fromMap(Map<String, dynamic> map) {
    return Bookmark(
      id: map['id'].toString(),
      title: map['title'].toString(),
      url: map['url'].toString(),
      domain: map['domain'].toString(),
      folder: map['folder'].toString(),
      savedAt: DateTime.parse(map['savedAt'].toString()),
      icon: map['icon'].toString(),
    );
  }
}

class HistoryEntryFromJson {
  const HistoryEntryFromJson();

  static HistoryEntry fromMap(Map<String, dynamic> map) {
    return HistoryEntry(
      id: map['id'].toString(),
      title: map['title'].toString(),
      url: map['url'].toString(),
      timestamp: DateTime.parse(map['timestamp'].toString()),
      visits: (map['visits'] as num?)?.toInt() ?? 1,
      icon: map['icon'].toString(),
    );
  }
}

class DownloadFromJson {
  const DownloadFromJson();

  static Download fromMap(Map<String, dynamic> map) {
    return Download(
      id: map['id'].toString(),
      name: map['name'].toString(),
      type: map['type'].toString(),
      icon: map['icon'].toString(),
      url: map['url'].toString(),
      status: map['status'].toString(),
      savedAt: DateTime.parse(map['savedAt'].toString()),
      totalBytes: (map['totalBytes'] as num?)?.toInt() ?? 0,
      downloadedBytes: (map['downloadedBytes'] as num?)?.toInt() ?? 0,
      progress: (map['progress'] as num?)?.toDouble() ?? 0,
      speed: map['speed'] is String ? map['speed'] as String : null,
      remaining: map['remaining'] is String ? map['remaining'] as String : null,
      filePath: map['filePath'] is String ? map['filePath'] as String : null,
      error: map['error'] is String ? map['error'] as String : null,
    );
  }
}

class ShortcutFromJson {
  const ShortcutFromJson();

  static Shortcut fromMap(Map<String, dynamic> map) {
    return Shortcut(
      id: map['id'].toString(),
      title: map['title'].toString(),
      url: map['url'].toString(),
      icon: map['icon'].toString(),
    );
  }
}

String _fallbackTitle(String url) {
  final clean = url.replaceFirst(RegExp(r'^https?://'), '');
  final host = clean.split('/').first;
  if (host.isEmpty) return 'Untitled page';
  final parts = host.split('.');
  if (parts.length > 1) {
    return parts[0].toUpperCase() + parts.skip(1).join('.');
  }
  return host;
}

String _iconForUrl(String url) {
  final lower = url.toLowerCase();
  if (lower.contains('github')) return 'deployed_code';
  if (lower.contains('figma')) return 'design_services';
  if (lower.contains('youtube')) return 'play_circle_fill';
  if (lower.contains('gmail') || lower.contains('mail.google')) return 'mail';
  if (lower.contains('reddit')) return 'forum';
  if (lower.contains('docs.anthropic')) return 'auto_awesome';
  if (lower.contains('vercel')) return 'cloud_done';
  if (lower.contains('linear')) return 'layers';
  if (lower.contains('raycast')) return 'bolt';
  if (lower.contains('stripe')) return 'palette';
  if (lower.contains('mozilla') || lower.contains('mdn')) return 'code';
  return 'language';
}