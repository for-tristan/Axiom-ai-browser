import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'tabs_manager.dart';
import 'app_settings.dart' show AppSettings;
import 'theme.dart';
import 'workspace_page.dart';

/// Main menu sheet, matching the mobile design's "Browser Navigation & Main
/// Menu" screen. Every row is wired through callbacks so the host page can
/// act on it; rows without a callback (or decorative rows such as Password
/// Manager) show a short message instead.
class MainMenuSheet extends StatefulWidget {
  const MainMenuSheet({
    super.key,
    required this.onNewTab,
    required this.onPrivateTab,
    required this.onBookmarks,
    required this.onHistory,
    required this.onDownloads,
    required this.onSettings,
    required this.onClearData,
    this.onBack,
    this.onForward,
    this.onReload,
    this.onShare,
    this.onFindInPage,
    this.onReadingMode,
    this.onTranslate,
    this.onDesktopSite,
    this.desktopSiteOn = false,
    this.zoomLevel = 100,
    this.onZoomChanged,
    this.tabCount = 1,
  });

  final VoidCallback onNewTab;
  final VoidCallback onPrivateTab;
  final VoidCallback onBookmarks;
  final VoidCallback onHistory;
  final VoidCallback onDownloads;
  final VoidCallback onSettings;
  final VoidCallback onClearData;
  final VoidCallback? onBack;
  final VoidCallback? onForward;
  final VoidCallback? onReload;
  final VoidCallback? onShare;
  final VoidCallback? onFindInPage;
  final VoidCallback? onReadingMode;
  final VoidCallback? onTranslate;
  final VoidCallback? onDesktopSite;
  final bool desktopSiteOn;
  final ValueChanged<int>? onZoomChanged;
  final int zoomLevel;
  final int tabCount;

  @override
  State<MainMenuSheet> createState() => _MainMenuSheetState();
}

class _MainMenuSheetState extends State<MainMenuSheet> {
  late int _zoom = AppSettings.instance.textScale;
  late bool _desktopSiteOn = widget.desktopSiteOn;

  /// Closes the sheet first, then runs [action] on the host page.
  void _run(VoidCallback action) {
    Navigator.of(context).pop();
    action();
  }

  /// Closes the sheet, then opens the Workspace screen.
  void _openWorkspace() {
    // Capture the navigator BEFORE popping the sheet.
    final navigator = Navigator.of(context);
    navigator.pop();
    navigator.push(
      MaterialPageRoute<void>(builder: (_) => const WorkspacePage()),
    );
  }

  /// Default arrow/share actions for screens that do not supply their own.
  void _goHome() {
    final navigator = Navigator.of(context);
    navigator.pop();
    TabRouter.goHome(navigator);
  }

  void _goForward() {
    final navigator = Navigator.of(context);
    navigator.pop();
    TabRouter.forward(navigator);
  }

  void _shareLastTab() {
    final url = TabsManager.instance.lastWebTab?.url;
    if (url == null) {
      _toast('No website to share');
      return;
    }
    Clipboard.setData(ClipboardData(text: url));
    _toast('Link copied');
  }

  void _bumpZoom(int delta) {
    final next = (_zoom + delta).clamp(70, 130).toInt();
    if (next == _zoom) return;
    setState(() => _zoom = next);
    AppSettings.instance.update((s) => s.textScale = next);
    widget.onZoomChanged?.call(next);
  }

  void _toggleDesktopSite() {
    final callback = widget.onDesktopSite;
    if (callback == null) {
      _toast('Request Desktop Site needs an open website');
      return;
    }
    setState(() => _desktopSiteOn = !_desktopSiteOn);
    _run(callback);
  }

  void _toast(String message) {
    // Capture the messenger BEFORE popping the sheet, then surface the
    // message on the host page once the sheet is gone.
    final messenger = ScaffoldMessenger.of(context);
    Navigator.of(context).pop();
    messenger.showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Fixed header: dragging it pulls the menu down and closes it.
          Container(
            width: 40,
            height: 4,
            margin: const EdgeInsets.only(top: BSpace.sm),
            decoration: BoxDecoration(
              color: BColors.outlineSubtle,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          // Quick top row: Back, Forward, Reload, Share (design group A).
          Padding(
            padding: const EdgeInsets.fromLTRB(
              BSpace.md,
              BSpace.sm,
              BSpace.md,
              BSpace.sm,
            ),
            child: Row(
              children: [
                _MenuNavButton(
                  icon: Icons.arrow_back,
                  tooltip: 'Back',
                  onTap: widget.onBack == null
                      ? _goHome
                      : () => _run(widget.onBack!),
                ),
                _MenuNavButton(
                  icon: Icons.arrow_forward,
                  tooltip: 'Forward',
                  onTap: widget.onForward == null
                      ? _goForward
                      : () => _run(widget.onForward!),
                ),
                _MenuNavButton(
                  icon: Icons.refresh,
                  tooltip: 'Reload',
                  onTap: widget.onReload == null
                      ? null
                      : () => _run(widget.onReload!),
                ),
                _MenuNavButton(
                  icon: Icons.ios_share,
                  tooltip: 'Share',
                  onTap: widget.onShare == null
                      ? _shareLastTab
                      : () => _run(widget.onShare!),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: BColors.outlineSubtle),
          Flexible(
            child: SingleChildScrollView(
              child: Padding(
                padding: const EdgeInsets.only(bottom: BSpace.lg),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _MenuSection('Tabs & Windows', [
                      _MenuRow(
                        icon: Icons.tab,
                        title: 'New Tab',
                        highlighted: true,
                        onTap: () => _run(widget.onNewTab),
                      ),
                      _MenuRow(
                        icon: Icons.visibility_off,
                        title: 'New Private Tab',
                        onTap: () => _run(widget.onPrivateTab),
                      ),
                    ]),
                    _MenuSection('Library, Security & Data', [
                      _MenuRow(
                        icon: Icons.workspaces_outline,
                        title: 'Workspaces',
                        badge: BColors.primary,
                        trailing: const _Chevron(),
                        onTap: _openWorkspace,
                      ),
                      _MenuRow(
                        icon: Icons.bookmarks,
                        title: 'Bookmarks',
                        badge: const Color(0xFFFFC266),
                        trailing: const _Chevron(),
                        onTap: () => _run(widget.onBookmarks),
                      ),
                      _MenuRow(
                        icon: Icons.history,
                        title: 'History',
                        badge: const Color(0xFF66C2FF),
                        trailing: const _Chevron(),
                        onTap: () => _run(widget.onHistory),
                      ),
                      _MenuRow(
                        icon: Icons.download,
                        title: 'Downloads',
                        badge: const Color(0xFF66E0A3),
                        trailing: const _Chevron(),
                        onTap: () => _run(widget.onDownloads),
                      ),
                      _MenuRow(
                        icon: Icons.key,
                        title: 'Password Manager',
                        onTap: () => _toast(
                          'Password Manager requires an account — connect the backend first',
                        ),
                      ),
                      _MenuRow(
                        icon: Icons.delete_sweep,
                        title: 'Clear Browsing Data',
                        onTap: () => _run(widget.onClearData),
                      ),
                    ]),
                    _MenuSection('Zoom', [
                      _MenuRow(
                        icon: Icons.zoom_in,
                        title: 'Text Size',
                        trailing: _ZoomStepper(
                          value: _zoom,
                          onDecrement: () => _bumpZoom(-10),
                          onIncrement: () => _bumpZoom(10),
                        ),
                      ),
                    ]),
                    _MenuSection('Page Actions & Tools', [
                      _MenuRow(
                        icon: Icons.chrome_reader_mode,
                        title: 'Reading Mode',
                        badge: const Color(0xFFFF9F6B),
                        onTap: widget.onReadingMode != null
                            ? () => _run(widget.onReadingMode!)
                            : null,
                      ),
                      _MenuRow(
                        icon: Icons.find_in_page,
                        title: 'Find in Page',
                        onTap: widget.onFindInPage != null
                            ? () => _run(widget.onFindInPage!)
                            : () => _toast('Find in Page needs an open website'),
                      ),
                      _MenuRow(
                        icon: Icons.translate,
                        title: 'Translate',
                        onTap: widget.onTranslate != null
                            ? () => _run(widget.onTranslate!)
                            : () => _toast('Translate needs an open website'),
                      ),
                      _MenuRow(
                        icon: Icons.desktop_windows,
                        title: 'Request Desktop Site',
                        trailing: Switch(
                          value: _desktopSiteOn,
                          onChanged: widget.onDesktopSite != null
                              ? (_) => _toggleDesktopSite()
                              : null,
                          activeTrackColor: BColors.primary,
                          materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        onTap: _toggleDesktopSite,
                      ),
                    ]),
                    _MenuSection('Settings', [
                      _MenuRow(
                        icon: Icons.settings,
                        title: 'Settings',
                        badge: const Color(0xFFB8B8C2),
                        onTap: () => _run(widget.onSettings),
                      ),
                    ]),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Chevron extends StatelessWidget {
  const _Chevron();

  @override
  Widget build(BuildContext context) {
    return Icon(
      Icons.chevron_right,
      size: 18,
      color: BColors.onSurfaceVariant,
    );
  }
}

class _MenuNavButton extends StatelessWidget {
  const _MenuNavButton({required this.icon, required this.tooltip, this.onTap});

  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: Tooltip(
          message: tooltip,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(10),
            child: Container(
              height: 36,
              decoration: BoxDecoration(
                color: BColors.surface.withValues(alpha: enabled ? 0.7 : 0.4),
                border: Border.all(color: BColors.outlineSubtle),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                icon,
                size: 17,
                color: enabled
                    ? BColors.onSurface
                    : BColors.onSurfaceVariant.withValues(alpha: 0.5),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MenuSection extends StatelessWidget {
  const _MenuSection(this.title, this.items);

  final String title;
  final List<Widget> items;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: BSpace.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              BSpace.lg,
              BSpace.xs,
              BSpace.lg,
              BSpace.xs,
            ),
            child: Text(
              title.toUpperCase(),
              style: BTypography.labelSmall(color: BColors.onSurfaceVariant),
            ),
          ),
          ...items,
        ],
      ),
    );
  }
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({
    required this.icon,
    required this.title,
    this.trailing,
    this.badge,
    this.highlighted = false,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final Widget? trailing;

  /// Accent for the rounded icon tile; null draws a plain icon.
  final Color? badge;
  final bool highlighted;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: BSpace.lg,
          vertical: BSpace.sm,
        ),
        decoration: BoxDecoration(
          color: highlighted
              ? BColors.accentPurpleSoft.withValues(alpha: 0.35)
              : null,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: badge?.withValues(alpha: 0.16),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                icon,
                size: 20,
                color: badge ??
                    (highlighted ? BColors.primary : BColors.onSurfaceVariant),
              ),
            ),
            const SizedBox(width: BSpace.md),
            Expanded(child: Text(title, style: BTypography.bodySmall())),
            if (trailing != null) trailing!,
          ],
        ),
      ),
    );
  }
}

class _ZoomStepper extends StatelessWidget {
  const _ZoomStepper({
    required this.value,
    required this.onDecrement,
    required this.onIncrement,
  });

  final int value;
  final VoidCallback onDecrement;
  final VoidCallback onIncrement;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: BColors.surface,
        border: Border.all(color: BColors.outlineSubtle),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            visualDensity: VisualDensity.compact,
            iconSize: 18,
            tooltip: 'Zoom out',
            onPressed: value > 50 ? onDecrement : null,
            icon: Icon(
              Icons.remove,
              size: 18,
              color: BColors.onSurfaceVariant,
            ),
          ),
          SizedBox(
            width: 44,
            child: Text(
              '$value%',
              textAlign: TextAlign.center,
              style: BTypography.monoSmall(color: BColors.onSurface),
            ),
          ),
          IconButton(
            visualDensity: VisualDensity.compact,
            iconSize: 18,
            tooltip: 'Zoom in',
            onPressed: value < 200 ? onIncrement : null,
            icon: Icon(
              Icons.add,
              size: 18,
              color: BColors.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}