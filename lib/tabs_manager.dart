import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'bookmarks_page.dart' as bookmarks;
import 'browser_page.dart' as browser;
import 'downloads_page.dart';
import 'history_page.dart';
import 'settings_page.dart';

enum TabKind { home, web, settings, history, bookmarks, downloads }

class BrowserTab {
  BrowserTab({
    required this.id,
    required this.kind,
    required this.title,
    this.url = '',
  });

  final String id;
  final TabKind kind;
  String title;
  String url;

  Map<String, dynamic> toJson() => {
    'id': id,
    'kind': kind.name,
    'title': title,
    'url': url,
  };

  static BrowserTab? fromJson(Map<String, dynamic> map) {
    final rawId = map['id']?.toString();
    final rawKind = map['kind']?.toString();
    final rawTitle = map['title']?.toString();
    final rawUrl = map['url']?.toString() ?? '';
    if (rawId == null || rawId.isEmpty || rawKind == null || rawTitle == null) {
      return null;
    }

    TabKind? matchedKind;
    for (final k in TabKind.values) {
      if (k.name == rawKind) {
        matchedKind = k;
        break;
      }
    }
    if (matchedKind == null) return null;

    return BrowserTab(
      id: rawId,
      kind: matchedKind,
      title: rawTitle,
      url: rawUrl,
    );
  }
}

class TabsManager extends ChangeNotifier {
  TabsManager._() {
    _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
  }

  static final TabsManager instance = TabsManager._();

  static const _tabsKey = 'axiom.tabs.v1';
  static const _seqKey = 'axiom.tabs_seq.v1';

  final List<BrowserTab> _tabs = <BrowserTab>[];
  int _seq = 0;

  /// The last website tab the user was in (target of the Forward arrow).
  String? _lastWebId;
  bool _loaded = false;

  /// True while the stack is being rebuilt to switch tabs, so popped routes
  /// are not treated as closed tabs.
  bool switching = false;

  List<BrowserTab> get tabs => List.unmodifiable(_tabs);
  int get count => _tabs.length;
  bool get loaded => _loaded;

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final savedSeq = prefs.getInt(_seqKey);
    if (savedSeq != null && savedSeq > _seq) {
      _seq = savedSeq;
    }

    _lastWebId = prefs.getString('axiom.last_tab.v1');
    final rawTabs = prefs.getString(_tabsKey);
    if (rawTabs != null && rawTabs.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawTabs);
        if (decoded is List) {
          final restored = <BrowserTab>[];
          for (final item in decoded) {
            if (item is Map<String, dynamic>) {
              final tab = BrowserTab.fromJson(item);
              if (tab != null) {
                restored.add(tab);
                final match = RegExp(r'^tab-(\d+)$').firstMatch(tab.id);
                if (match != null) {
                  final numId = int.tryParse(match.group(1)!);
                  if (numId != null && numId >= _seq) {
                    _seq = numId + 1;
                  }
                }
              }
            }
          }
          if (restored.isNotEmpty) {
            _tabs
              ..clear()
              ..addAll(restored);
          }
        }
      } catch (_) {
        // Keep current tabs if stored JSON is malformed.
      }
    }

    if (_tabs.isEmpty) {
      _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
    }

    _loaded = true;
    await _persist();
    notifyListeners();
  }

  Future<void> _persist() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _tabsKey,
      jsonEncode(_tabs.map((t) => t.toJson()).toList()),
    );
    await prefs.setInt(_seqKey, _seq);
    if (_lastWebId != null) {
      await prefs.setString('axiom.last_tab.v1', _lastWebId!);
    }
  }

  BrowserTab _newTab(TabKind kind, String title, String url) {
    return BrowserTab(id: 'tab-${_seq++}', kind: kind, title: title, url: url);
  }

  static String defaultTitle(TabKind kind) {
    return switch (kind) {
      TabKind.home => 'Home',
      TabKind.web => 'New tab',
      TabKind.settings => 'Settings',
      TabKind.history => 'History',
      TabKind.bookmarks => 'Bookmarks',
      TabKind.downloads => 'Downloads',
    };
  }

  BrowserTab? byId(String? id) {
    if (id == null) return null;
    for (final tab in _tabs) {
      if (tab.id == id) return tab;
    }
    return null;
  }

  static bool _isSite(BrowserTab tab) =>
      tab.kind == TabKind.web &&
          tab.url.isNotEmpty &&
          !tab.url.startsWith('browser://');

  void remember(BrowserTab tab) {
    if (!_isSite(tab)) return;
    _lastWebId = tab.id;
    _persist();
  }

  /// Last visited website tab, or the newest one if that was closed.
  BrowserTab? get lastWebTab {
    final last = byId(_lastWebId);
    if (last != null) return last;
    for (final tab in _tabs.reversed) {
      if (_isSite(tab)) return tab;
    }
    return null;
  }

  BrowserTab create(TabKind kind, {String? title, String url = ''}) {
    final tab = _newTab(kind, title ?? defaultTitle(kind), url);
    _tabs.add(tab);
    _persist();
    notifyListeners();
    return tab;
  }

  void update(String? id, {String? title, String? url}) {
    final tab = byId(id);
    if (tab == null) return;
    var changed = false;
    if (title != null && title.isNotEmpty && title != tab.title) {
      tab.title = title;
      changed = true;
    }
    if (url != null && url.isNotEmpty && url != tab.url) {
      tab.url = url;
      changed = true;
    }
    if (changed) {
      if (_isSite(tab)) _lastWebId = tab.id;
      _persist();
      notifyListeners();
    }
  }

  void close(String? id) {
    if (id == null) return;
    final before = _tabs.length;
    _tabs.removeWhere((t) => t.id == id);
    if (_tabs.length == before) return;
    if (_tabs.isEmpty) {
      _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
    }
    _persist();
    notifyListeners();
  }

  void closeAll() {
    _tabs.clear();
    _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
    _persist();
    notifyListeners();
  }
}

/// Removes a tab automatically when its page is popped by the user.
class TabsObserver extends NavigatorObserver {
  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) {
    _closeFor(route);
  }

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) {
    _closeFor(route);
  }

  void _closeFor(Route<dynamic> route) {
    if (TabsManager.instance.switching) return;
    if (route.settings.name != TabRouter.routeName) return;
    final id = route.settings.arguments;
    if (id is String) TabsManager.instance.close(id);
  }
}

class TabRouter {
  static const routeName = 'tab';

  static Route<void> routeFor(BrowserTab tab) {
    TabsManager.instance.remember(tab);
    return MaterialPageRoute<void>(
      settings: RouteSettings(name: routeName, arguments: tab.id),
      builder: (_) => _pageFor(tab),
    );
  }

  static Widget _pageFor(BrowserTab tab) {
    return switch (tab.kind) {
      TabKind.web => browser.BrowserPage(address: tab.url, tabId: tab.id),
      TabKind.settings => const SettingsPage(),
      TabKind.history => const HistoryPage(),
      TabKind.bookmarks => const bookmarks.BookmarksPage(),
      TabKind.downloads => const DownloadsPage(),
      TabKind.home => const SizedBox.shrink(),
    };
  }

  static String _initialTitle(String address) {
    if (address == 'browser://newtab') return 'New tab';
    if (address == 'browser://private') return 'Private tab';
    return address;
  }

  /// Opens a website (or new tab page) as a NEW tab.
  static Future<void> openWeb(BuildContext context, String address) {
    final tab = TabsManager.instance.create(
      TabKind.web,
      title: _initialTitle(address),
      url: address,
    );
    return Navigator.of(context).push(routeFor(tab));
  }

  /// Opens settings / history / bookmarks / downloads as a NEW tab.
  static Future<void> openPage(BuildContext context, TabKind kind) {
    final tab = TabsManager.instance.create(kind);
    return Navigator.of(context).push(routeFor(tab));
  }

  /// Shows an existing tab as a full page (stack becomes: Home + that tab).
  static void switchTo(NavigatorState nav, BrowserTab tab) {
    final manager = TabsManager.instance;
    manager.switching = true;
    try {
      nav.popUntil((route) => route.isFirst);
    } finally {
      manager.switching = false;
    }
    if (tab.kind != TabKind.home) {
      nav.push(routeFor(tab));
    }
  }

  /// Returns to the last website tab.
  static void forward(NavigatorState nav) {
    final tab = TabsManager.instance.lastWebTab;
    if (tab == null) {
      ScaffoldMessenger.of(nav.context).showSnackBar(
        const SnackBar(content: Text('No tab to go forward to')),
      );
      return;
    }
    switchTo(nav, tab);
  }

  static void goHome(NavigatorState nav) {
    final manager = TabsManager.instance;
    manager.switching = true;
    try {
      nav.popUntil((route) => route.isFirst);
    } finally {
      manager.switching = false;
    }
  }
}