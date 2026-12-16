import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'theme.dart';

/// The single Flutter screen: a React browser UI hosted in a WebView, with
/// real native WebViews overlaid per site tab.
///
/// Architecture
/// -----------
/// The React bundle at `assets/web/index.html` (built from the latest
/// `apps/frontend` source via `vite-plugin-singlefile`) renders the whole
/// browser chrome: tab strip, address bar, home page, AI assistant, settings,
/// history, bookmarks. It believes it's talking to Electron `<webview>`
/// elements, but on mobile every webview call is routed to this Flutter
/// screen through a JS bridge.
///
/// Bridge protocol (mirrors `assets/src/native/bridge.ts`)
/// -------------------------------------------------------
///   React → Flutter :  `AxiomBridge.postMessage(JSON)` — types:
///                      bounds | show | load | close | back | forward | reload | stop
///   Flutter → React:  `window.__axiomNative({...})` — types:
///                      state {id, loading, url, title, favicon, error,
///                             canGoBack, canGoForward}
///                      openUrl {url}
///
/// The Flutter side keeps one `WebViewController` per site tab (keyed by the
/// React tab id) and positions it with `Positioned.fromRect` over the content
/// rect that React reports via `bounds`. Non-visible tabs are `Offstage`d so
/// their state (scroll position, form input) is preserved.
class WebsitePage extends StatefulWidget {
  const WebsitePage({super.key});

  @override
  State<WebsitePage> createState() => _WebsitePageState();
}

class _WebsitePageState extends State<WebsitePage> {
  /// Splash cover color = the dark `--bg` token so the transition into the
  /// React UI is seamless (the bundle's body is the same color).
  static const Color _coverColor = AxiomColors.bg;
  bool _splashLoaded = false;

  /// The React browser shell (tab strip + address bar + home + AI) lives here.
  late final WebViewController _homeController;

  /// One native WebView per site tab, keyed by the React tab id.
  final Map<int, WebViewController> _siteControllers = {};
  final Set<int> _failedIds = {};

  /// Content rect React reports via `bounds`; the native WebViews are
  /// positioned exactly over it.
  Rect _bounds = Rect.zero;
  int? _visibleId;

  @override
  void initState() {
    super.initState();

    _homeController = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(_coverColor)
      // The React UI is built for a phone; prevent the WebView itself from
      // pinch-zooming the app chrome (the page sets its own viewport).
      ..enableZoom(false)
      ..addJavaScriptChannel(
        'AxiomBridge',
        onMessageReceived: (JavaScriptMessage m) => _onBridgeMessage(m.message),
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageFinished: (_) => _hideSplash(),
          onWebResourceError: (_) => _hideSplash(),
          onNavigationRequest: (NavigationRequest request) {
            // The home controller only ever hosts the bundled React UI; any
            // attempt to navigate away to http(s) is handed to React so it can
            // open it in a site tab.
            if (request.url.startsWith('http')) {
              _sendToWeb({'type': 'openUrl', 'url': request.url});
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
        ),
      )
      ..loadFlutterAsset('assets/web/index.html');
  }

  void _hideSplash() {
    if (!mounted || _splashLoaded) return;
    setState(() => _splashLoaded = true);
  }

  // ---------- Flutter → React ----------

  void _sendToWeb(Map<String, dynamic> data) {
    if (!mounted) return;
    _homeController.runJavaScript(
      'window.__axiomNative && window.__axiomNative(${jsonEncode(data)});',
    );
  }

  // ---------- React → Flutter ----------

  double _num(dynamic v) => (v as num?)?.toDouble() ?? 0;

  void _onBridgeMessage(String raw) {
    Map<String, dynamic> msg;
    try {
      msg = jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return;
    }

    final int? id = (msg['id'] as num?)?.toInt();

    switch (msg['type']) {
      case 'bounds':
        final rect = Rect.fromLTWH(
          _num(msg['left']),
          _num(msg['top']),
          _num(msg['width']),
          _num(msg['height']),
        );
        if (rect != _bounds && mounted) setState(() => _bounds = rect);
        break;
      case 'show':
        if (mounted) setState(() => _visibleId = id);
        break;
      case 'load':
        if (id != null) _loadInTab(id, (msg['url'] as String?) ?? '');
        break;
      case 'close':
        if (id != null) _closeTab(id);
        break;
      case 'back':
        if (id != null) _siteControllers[id]?.goBack();
        break;
      case 'forward':
        if (id != null) _siteControllers[id]?.goForward();
        break;
      case 'reload':
        if (id != null) _siteControllers[id]?.reload();
        break;
      case 'stop':
        if (id != null) _siteControllers[id]?.runJavaScript('window.stop();');
        break;
    }
  }

  void _closeTab(int id) {
    if (!mounted) return;
    setState(() {
      _siteControllers.remove(id);
      _failedIds.remove(id);
      if (_visibleId == id) _visibleId = null;
    });
  }

  Future<void> _reportNavFlags(int id) async {
    final c = _siteControllers[id];
    if (c == null) return;
    final back = await c.canGoBack();
    final forward = await c.canGoForward();
    _sendToWeb({
      'type': 'state',
      'id': id,
      'canGoBack': back,
      'canGoForward': forward,
    });
  }

  Future<void> _reportFinished(int id, String url) async {
    final c = _siteControllers[id];
    if (c == null) return;

    final back = await c.canGoBack();
    final forward = await c.canGoForward();

    // If the load failed, don't report the Android error page's URL/title.
    if (_failedIds.contains(id)) {
      _sendToWeb({
        'type': 'state',
        'id': id,
        'loading': false,
        'canGoBack': back,
        'canGoForward': forward,
      });
      return;
    }

    final rawTitle = (await c.getTitle())?.trim() ?? '';
    final host = Uri.tryParse(url)?.host ?? '';
    final title = rawTitle.isEmpty ? host : rawTitle;

    _sendToWeb({
      'type': 'state',
      'id': id,
      'loading': false,
      'url': url,
      'title': title,
      'canGoBack': back,
      'canGoForward': forward,
      if (host.isNotEmpty)
        'favicon': 'https://www.google.com/s2/favicons?domain=$host&sz=64',
    });
  }

  /// Open/load a site URL in the native WebView for tab [id], creating the
  /// controller on first use.
  void _loadInTab(int id, String url) {
    if (url.isEmpty) return;
    final uri = Uri.tryParse(url);
    if (uri == null) return;

    _failedIds.remove(id);

    final existing = _siteControllers[id];
    if (existing != null) {
      existing.loadRequest(uri);
      return;
    }

    final controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(Colors.white)
      // Let sites use their own zoom; allow media autoplay.
      ..enableZoom(true)
      ..setMediaPlaybackRequiresUserGesture(false)
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (String pageUrl) {
            _failedIds.remove(id);
            _sendToWeb({
              'type': 'state',
              'id': id,
              'loading': true,
              'url': pageUrl,
            });
          },
          onUrlChange: (UrlChange change) {
            final u = change.url;
            if (u == null) return;
            _sendToWeb({'type': 'state', 'id': id, 'url': u});
            _reportNavFlags(id);
          },
          onPageFinished: (String pageUrl) => _reportFinished(id, pageUrl),
          onWebResourceError: (WebResourceError error) {
            if (error.isForMainFrame != true) return;
            _failedIds.add(id);
            _sendToWeb({
              'type': 'state',
              'id': id,
              'loading': false,
              'error': error.description.replaceFirst('net::', ''),
            });
          },
          onNavigationRequest: (NavigationRequest request) {
            final scheme = Uri.tryParse(request.url)?.scheme ?? '';
            const allowed = {'http', 'https', 'about', 'data', 'blob'};
            return allowed.contains(scheme)
                ? NavigationDecision.navigate
                : NavigationDecision.prevent;
          },
        ),
      )
      ..loadRequest(uri);

    if (!mounted) return;
    setState(() => _siteControllers[id] = controller);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      // No SafeArea: the React UI handles the notch/status-bar insets itself
      // via env(safe-area-inset-*) in mobile.css, and we want edge-to-edge.
      body: Stack(
        children: [
          // React browser shell.
          WebViewWidget(
            key: const ValueKey('home'),
            controller: _homeController,
          ),

          // Per-site native WebViews, positioned over the content rect.
          if (!_bounds.isEmpty)
            for (final entry in _siteControllers.entries)
              Positioned.fromRect(
                rect: _bounds,
                child: Offstage(
                  offstage: entry.key != _visibleId,
                  child: WebViewWidget(
                    key: ValueKey('site-${entry.key}'),
                    controller: entry.value,
                  ),
                ),
              ),

          // Splash cover: hides the brief blank frame before the bundle
          // paints. Fades out once the home WebView reports page finished.
          Positioned.fill(
            child: IgnorePointer(
              ignoring: _splashLoaded,
              child: AnimatedOpacity(
                opacity: _splashLoaded ? 0.0 : 1.0,
                duration: const Duration(milliseconds: 300),
                child: const ColoredBox(color: _coverColor),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
