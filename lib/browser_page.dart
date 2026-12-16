import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';

import 'ai_chat.dart';
import 'common.dart';
import 'data.dart';
import 'download_manager.dart';
import 'main_menu_sheet.dart';
import 'store.dart';
import 'tabs_manager.dart';
import 'theme.dart';

Future<void> _showDownloadSheet(BuildContext context, String url, {bool video = false}) async {
  final ok = url.startsWith('http') || url.startsWith('data:');
  final messenger = ScaffoldMessenger.of(context);
  if (!ok) {
    messenger.showSnackBar(const SnackBar(content: Text('This is a streaming video and cannot be downloaded')));
    return;
  }
  final yes = await showModalBottomSheet<bool>(
    context: context,
    backgroundColor: BColors.surfaceContainer,
    builder: (sheet) => SafeArea(
      child: ListTile(
        leading: const Icon(Icons.download, color: BColors.primary),
        title: Text(video ? 'Download video' : 'Download image'),
        onTap: () => Navigator.pop(sheet, true),
      ),
    ),
  );
  if (yes != true) return;
  messenger.showSnackBar(const SnackBar(content: Text('Download started, check Downloads')));
  final ext = RegExp(r'\.(png|jpe?g|gif|webp|mp4|webm|mov)($|\?)', caseSensitive: false)
      .firstMatch(url)?.group(1) ?? (video ? 'mp4' : 'jpg');
  await DownloadManager.instance.start(DownloadStartRequest(
    url: WebUri(url),
    contentLength: 0,
    mimeType: video ? 'video/mp4' : 'image/jpeg',
    suggestedFilename: '${video ? 'video' : 'image'}_${DateTime.now().millisecondsSinceEpoch}.$ext',
  ));
}

class BrowserPage extends StatefulWidget {
  const BrowserPage({super.key, required this.address, this.tabId});

  final String address;

  /// Id of the tab this page belongs to (used to keep the tab list in sync).
  final String? tabId;

  @override
  State<BrowserPage> createState() => _BrowserPageState();
}

class _BrowserPageState extends State<BrowserPage> {
  late final TextEditingController _address;
  InAppWebViewController? _controller;
  String _url = '';
  String _title = '';
  bool _bookmarked = false;
  bool _loading = false;
  bool _sheetOpen = false;
  int _zoom = 100;

  Future<void> _offerDownload(String url, {bool video = false}) async {
    if (_sheetOpen || !mounted) return;
    _sheetOpen = true;
    await _showDownloadSheet(context, url, video: video);
    _sheetOpen = false;
  }

  @override
  void initState() {
    super.initState();
    final initial = _resolveUrl(widget.address);
    _url = initial;
    _address = TextEditingController(text: _url);
    _bookmarked = _isWebUrl(_url) && AppStore.instance.isBookmarked(_url);
  }

  @override
  void dispose() {
    _address.dispose();
    super.dispose();
  }

  void _open() {
    final input = _address.text.trim();
    if (input.isEmpty) return;

    final url = _resolveUrl(input);
    if (url == _url) {
      _controller?.reload();
      return;
    }

    setState(() {
      _url = url;
      _address.text = url;
      _loading = true;
    });
    TabsManager.instance.update(widget.tabId, url: url);
    FocusScope.of(context).unfocus();
    _controller?.loadUrl(urlRequest: URLRequest(url: WebUri(url)));
  }

  Future<void> _toggleBookmark() async {
    if (!_isWebUrl(_url)) return;

    final existing = AppStore.instance.bookmarkByUrl(_url);
    if (existing != null) {
      await AppStore.instance.deleteBookmarks([existing.id]);
      if (!mounted) return;
      setState(() => _bookmarked = false);
      _snack('Bookmark removed');
      return;
    }

    final bookmark = Bookmark(
      id: 'bm-${_url.hashCode}',
      title: _title.trim().isEmpty ? _fallbackTitle(_url) : _title.trim(),
      url: _url,
      domain: _domain(_url),
      folder: 'Bookmarks Bar',
      savedAt: DateTime.now(),
      icon: 'auto_awesome',
    );
    await AppStore.instance.addBookmark(bookmark);
    if (!mounted) return;
    setState(() => _bookmarked = true);
    _snack('Bookmark added');
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
      );
  }

  @override
  Widget build(BuildContext context) {
    if (!_isWebUrl(_url)) {
      return _StartPage(
        address: _address,
        onOpen: _open,
        onBack: () => Navigator.of(context).pop(),
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _goBack(context);
      },
      child: Scaffold(
        backgroundColor: BColors.surface,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              BrowserTopBar(
                address: _url,
                onBack: () => _goBack(context),
                onMenu: _showMenu,
                onBookmark: _toggleBookmark,
                bookmarked: _bookmarked,
                addressController: _address,
                onAddressSubmitted: (_) => _open(),
                onAi: _openAi,
              ),
              if (_loading) const LinearProgressIndicator(minHeight: 2),
              Expanded(
                child: InAppWebView(
                  initialUrlRequest: URLRequest(url: WebUri(_url)),
                  initialSettings: InAppWebViewSettings(
                    useOnDownloadStart: true,
                    useShouldOverrideUrlLoading: true,
                    mediaPlaybackRequiresUserGesture: false,
                    supportMultipleWindows: false,
                    isInspectable: false,
                  ),
                  onWebViewCreated: (controller) {
                    _controller = controller;
                    controller.addJavaScriptHandler(
                      handlerName: 'video',
                      callback: (args) =>
                          _offerDownload('${args.first}', video: true),
                    );
                  },
                  // Long press on a video (images use the hit test below).
                  initialUserScripts: UnmodifiableListView([
                    UserScript(
                      injectionTime: UserScriptInjectionTime.AT_DOCUMENT_END,
                      source: '''
document.addEventListener('contextmenu', function (e) {
  var v = document.elementsFromPoint(e.clientX, e.clientY)
      .find(function (x) { return x.tagName === 'VIDEO'; });
  if (!v) return;
  e.preventDefault();
  window.flutter_inappwebview.callHandler('video',
      v.currentSrc || (v.querySelector('source') || {}).src || '');
}, true);''',
                    ),
                  ]),
                  onLongPressHitTestResult: (controller, hit) {
                    final image =
                        hit.type == InAppWebViewHitTestResultType.IMAGE_TYPE ||
                            hit.type ==
                                InAppWebViewHitTestResultType.SRC_IMAGE_ANCHOR_TYPE;
                    final src = hit.extra;
                    if (image && src != null) _offerDownload(src);
                  },
                  // Keeps every navigation inside the app: external schemes
                  // (intent://, market://, googlechrome://, ...) are blocked
                  // so Google / other apps never take over the page.
                  shouldOverrideUrlLoading: (controller, action) async {
                    final uri = action.request.url;
                    if (uri == null) return NavigationActionPolicy.ALLOW;
                    final scheme = uri.scheme.toLowerCase();
                    const allowed = {
                      'http',
                      'https',
                      'about',
                      'data',
                      'blob',
                      'file',
                      'javascript',
                    };
                    if (allowed.contains(scheme)) {
                      return NavigationActionPolicy.ALLOW;
                    }
                    if (scheme == 'intent') {
                      final match = RegExp(
                        r'S\.browser_fallback_url=([^;]+)',
                      ).firstMatch(uri.toString());
                      if (match != null) {
                        final fallback = Uri.decodeComponent(match.group(1)!);
                        if (_isWebUrl(fallback)) {
                          controller.loadUrl(
                            urlRequest: URLRequest(url: WebUri(fallback)),
                          );
                        }
                      }
                    }
                    return NavigationActionPolicy.CANCEL;
                  },
                  onLoadStart: (controller, url) {
                    final value = url?.toString();
                    if (value == null || !mounted) return;
                    setState(() {
                      _url = value;
                      _address.text = value;
                      _loading = true;
                    });
                    TabsManager.instance.update(widget.tabId, url: value);
                  },
                  onLoadStop: (controller, url) async {
                    final value = url?.toString() ?? _url;
                    final title = await controller.getTitle() ?? '';
                    final safeTitle = title.trim().isEmpty
                        ? _fallbackTitle(value)
                        : title.trim();
                    if (!mounted) return;
                    if (!_isWebUrl(value)) {
                      setState(() => _loading = false);
                      return;
                    }
                    setState(() {
                      _url = value;
                      _address.text = value;
                      _title = safeTitle;
                      _bookmarked = AppStore.instance.isBookmarked(value);
                      _loading = false;
                    });
                    TabsManager.instance.update(
                      widget.tabId,
                      title: safeTitle,
                      url: value,
                    );
                    await AppStore.instance.recordHistory(safeTitle, value);
                    await _applyZoom();
                  },
                  onDownloadStartRequest: (controller, request) {
                    unawaited(DownloadManager.instance.start(request));
                  },
                  onReceivedError: (controller, request, error) {
                    if (mounted) setState(() => _loading = false);
                  },
                ),
              ),
            ],
          ),
        ),
        bottomNavigationBar: BrowserBottomBar(
          onBack: () => _goBack(context),
          onForward: () => _goForward(),
          onRefresh: () {
            _controller?.reload();
          },
          onBookmarks: () => TabRouter.openPage(context, TabKind.bookmarks),
          onMenu: _showMenu,
        ),
      ),
    );
  }

  /// Opens the full-screen AI chat with the current page as context.
  Future<void> _openAi() async {
    String? text;
    try {
      final result = await _controller?.evaluateJavascript(
        source: 'document.body ? document.body.innerText : ""',
      );
      if (result is String && result.trim().isNotEmpty) {
        text = result.trim();
        if (text.length > 8000) text = text.substring(0, 8000);
      }
    } catch (_) {
      // The backend can still fetch the page from its URL.
    }
    if (!mounted) return;
    final title = _title.trim().isEmpty ? _domain(_url) : _title.trim();
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AiChatPage(
          pageContext: text,
          pageContextTitle: title,
          pageUrl: _url,
          pageTitle: title,
        ),
      ),
    );
  }

  Future<void> _menuBack() async {
    final controller = _controller;
    if (controller != null && await controller.canGoBack()) {
      await controller.goBack();
    }
  }

  Future<void> _copyLink() async {
    await Clipboard.setData(ClipboardData(text: _url));
    _snack('Link copied');
  }

  void _translate() {
    final target = Uri.encodeComponent(_url);
    _controller?.loadUrl(
      urlRequest: URLRequest(
        url: WebUri('https://translate.google.com/translate?sl=auto&tl=en&u=$target'),
      ),
    );
  }

  Future<void> _findInPage() async {
    if (!mounted) return;
    var query = '';
    final result = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Find in page'),
        content: TextField(
          autofocus: true,
          decoration: const InputDecoration(hintText: 'Search this page'),
          onChanged: (value) => query = value,
          onSubmitted: (value) => Navigator.of(dialogContext).pop(value),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(query),
            child: const Text('Find'),
          ),
        ],
      ),
    );
    final text = result?.trim() ?? '';
    if (text.isEmpty || !mounted) return;
    final found = await _controller?.evaluateJavascript(
      source: 'window.find(${jsonEncode(text)}, false, false, true)',
    );
    if (found == false) _snack('No matches found');
  }

  Future<void> _setZoom(int value) async {
    _zoom = value;
    await _applyZoom();
  }

  Future<void> _applyZoom() async {
    try {
      await _controller?.evaluateJavascript(
        source:
        "document.documentElement.style.zoom = '${_zoom / 100}';",
      );
    } catch (_) {}
  }

  Future<void> _goBack(BuildContext context) async {
    final controller = _controller;
    if (controller != null && await controller.canGoBack()) {
      controller.goBack();
    } else if (context.mounted) {
      Navigator.of(context).pop();
    }
  }

  Future<void> _goForward() async {
    final controller = _controller;
    if (controller != null && await controller.canGoForward()) {
      controller.goForward();
    }
  }

  Future<void> _showMenu() async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: BColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) => MainMenuSheet(
        tabCount: TabsManager.instance.count,
        zoomLevel: _zoom,
        onZoomChanged: _setZoom,
        onBack: _menuBack,
        onForward: _goForward,
        onReload: () => _controller?.reload(),
        onShare: _copyLink,
        onFindInPage: _findInPage,
        onTranslate: _translate,
        onNewTab: () {
          if (!mounted) return;
          TabRouter.openWeb(context, 'browser://newtab');
        },
        onPrivateTab: () {
          if (!mounted) return;
          TabRouter.openWeb(context, 'browser://private');
        },
        onBookmarks: () {
          if (!mounted) return;
          TabRouter.openPage(context, TabKind.bookmarks);
        },
        onHistory: () {
          if (!mounted) return;
          TabRouter.openPage(context, TabKind.history);
        },
        onDownloads: () {
          if (!mounted) return;
          TabRouter.openPage(context, TabKind.downloads);
        },
        onSettings: () {
          if (!mounted) return;
          TabRouter.openPage(context, TabKind.settings);
        },
        onClearData: () {
          _clearData();
        },
      ),
    );
  }

  Future<void> _clearData() async {
    if (!mounted) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear Browsing Data?'),
        content: const Text(
          'This removes history, downloads, and bookmarks from this device.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Clear'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await AppStore.instance.clearAll();
    _snack('Browsing data cleared');
  }

  String _resolveUrl(String input) {
    final value = input.trim();
    if (value.isEmpty) return '';
    if (value.startsWith('browser://')) return value;
    if (value.startsWith('http://') || value.startsWith('https://')) {
      return value;
    }
    if (_looksLikeUrl(value)) return 'https://$value';
    return 'https://www.google.com/search?q=${Uri.encodeComponent(value)}';
  }

  bool _looksLikeUrl(String value) {
    if (value.contains(' ')) return false;
    final uri = Uri.tryParse(value);
    if (uri != null && uri.hasScheme && uri.scheme.isNotEmpty) {
      return true;
    }
    return RegExp(r'^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?(/[^\s]*)?$')
        .hasMatch(value);
  }

  bool _isWebUrl(String url) {
    return url.startsWith('http://') || url.startsWith('https://');
  }

  String _domain(String url) {
    final clean = url.replaceFirst(RegExp(r'^https?://'), '');
    return clean.split('/').first;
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
}

class _StartPage extends StatelessWidget {
  const _StartPage({
    required this.address,
    required this.onOpen,
    required this.onBack,
  });

  final TextEditingController address;
  final VoidCallback onOpen;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        child: Stack(
          children: [
            Center(
              child: Padding(
                padding: const EdgeInsets.all(BSpace.xl),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(
                        color: BColors.surfaceContainerLow,
                        border: Border.all(color: BColors.outlineSubtle),
                        borderRadius: BorderRadius.circular(24),
                      ),
                      child: const Icon(
                        Icons.language,
                        size: 36,
                        color: BColors.primary,
                      ),
                    ),
                    const SizedBox(height: BSpace.lg),
                    Text('New tab', style: BTypography.displayMobile()),
                    const SizedBox(height: BSpace.xs),
                    Text(
                      'Search the web or enter a website address.',
                      textAlign: TextAlign.center,
                      style: BTypography.bodySmallMuted(),
                    ),
                    const SizedBox(height: BSpace.lg),
                    SizedBox(
                      width: 360,
                      child: TextField(
                        controller: address,
                        textInputAction: TextInputAction.go,
                        onSubmitted: (_) => onOpen(),
                        decoration: const InputDecoration(
                          hintText: 'Search or enter website',
                        ),
                      ),
                    ),
                    const SizedBox(height: BSpace.sm),
                    SizedBox(
                      width: 360,
                      child: FilledButton(
                        onPressed: onOpen,
                        child: const Text('Open'),
                      ),
                    ),
                    const SizedBox(height: BSpace.md),
                    TextButton(
                      onPressed: onBack,
                      child: const Text('Back to home'),
                    ),
                  ],
                ),
              ),
            ),
            const Positioned(
              top: BSpace.sm,
              right: BSpace.md,
              child: TabCounterButton(),
            ),
          ],
        ),
      ),
    );
  }
}