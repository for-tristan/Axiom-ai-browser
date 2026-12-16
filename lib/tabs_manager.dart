import 'package:flutter/material.dart';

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
}

class TabsManager extends ChangeNotifier {
  TabsManager._() {
    _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
  }

  static final TabsManager instance = TabsManager._();

  final List<BrowserTab> _tabs = <BrowserTab>[];
  int _seq = 0;

  /// True while the stack is being rebuilt to switch tabs, so popped routes
  /// are not treated as closed tabs.
  bool switching = false;

  List<BrowserTab> get tabs => List.unmodifiable(_tabs);
  int get count => _tabs.length;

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

  BrowserTab create(TabKind kind, {String? title, String url = ''}) {
    final tab = _newTab(kind, title ?? defaultTitle(kind), url);
    _tabs.add(tab);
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
    if (changed) notifyListeners();
  }

  void close(String? id) {
    if (id == null) return;
    final before = _tabs.length;
    _tabs.removeWhere((t) => t.id == id);
    if (_tabs.length == before) return;
    if (_tabs.isEmpty) {
      _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
    }
    notifyListeners();
  }

  void closeAll() {
    _tabs.clear();
    _tabs.add(_newTab(TabKind.home, 'Home', 'browser://home'));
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
