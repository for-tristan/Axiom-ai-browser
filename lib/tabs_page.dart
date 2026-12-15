import 'package:flutter/material.dart';

import 'site_icon.dart';
import 'tabs_manager.dart';
import 'theme.dart';

class TabsPage extends StatefulWidget {
  const TabsPage({super.key, this.currentTabId});

  /// Id of the tab the user was on when opening this page (null = Home).
  final String? currentTabId;

  @override
  State<TabsPage> createState() => _TabsPageState();
}

class _TabsPageState extends State<TabsPage> {
  final TabsManager _manager = TabsManager.instance;
  bool _dirty = false;

  void _leave() {
    final nav = Navigator.of(context);
    if (!_dirty) {
      nav.pop();
      return;
    }
    final current = _manager.byId(widget.currentTabId);
    if (current != null) {
      TabRouter.switchTo(nav, current);
    } else {
      TabRouter.goHome(nav);
    }
  }

  bool _isCurrent(BrowserTab tab) {
    if (widget.currentTabId == null) return tab.kind == TabKind.home;
    return tab.id == widget.currentTabId;
  }

  void _select(BrowserTab tab) {
    final nav = Navigator.of(context);
    if (!_dirty && _isCurrent(tab)) {
      nav.pop();
      return;
    }
    if (tab.kind == TabKind.home) {
      TabRouter.goHome(nav);
    } else {
      TabRouter.switchTo(nav, tab);
    }
  }

  void _close(BrowserTab tab) {
    _dirty = true;
    _manager.close(tab.id);
  }

  void _closeAll() {
    final nav = Navigator.of(context);
    _manager.closeAll();
    TabRouter.goHome(nav);
  }

  // The + button opens the Home page.
  void _openHome() {
    final nav = Navigator.of(context);
    final hasHome = _manager.tabs.any((t) => t.kind == TabKind.home);
    if (!hasHome) {
      _manager.create(TabKind.home, url: 'browser://home');
    }
    TabRouter.goHome(nav);
  }

  IconData _icon(TabKind kind) {
    return switch (kind) {
      TabKind.home => Icons.home_outlined,
      TabKind.web => Icons.language,
      TabKind.settings => Icons.settings,
      TabKind.history => Icons.history,
      TabKind.bookmarks => Icons.bookmarks,
      TabKind.downloads => Icons.download,
    };
  }

  String _subtitle(BrowserTab tab) {
    return switch (tab.kind) {
      TabKind.web => tab.url,
      TabKind.home => 'browser://home',
      TabKind.settings => 'browser://settings',
      TabKind.history => 'browser://history',
      TabKind.bookmarks => 'browser://bookmarks',
      TabKind.downloads => 'browser://downloads',
    };
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: Scaffold(
        backgroundColor: BColors.surface,
        body: SafeArea(
          bottom: false,
          child: ListenableBuilder(
            listenable: _manager,
            builder: (context, _) {
              final tabs = _manager.tabs;
              return Column(
                children: [
                  Container(
                    decoration: const BoxDecoration(
                      color: BColors.surfaceContainerLow,
                      border: Border(
                        bottom: BorderSide(color: BColors.outlineSubtle),
                      ),
                    ),
                    padding: const EdgeInsets.symmetric(
                      horizontal: BSpace.md,
                      vertical: 6,
                    ),
                    child: Row(
                      children: [
                        BToolbarButton(
                          icon: Icons.arrow_back,
                          onTap: _leave,
                          tooltip: 'Back',
                          color: BColors.onSurfaceVariant,
                          size: 34,
                        ),
                        const SizedBox(width: BSpace.sm),
                        Text('Tabs', style: BTypography.headline()),
                        const SizedBox(width: BSpace.sm),
                        Text('${tabs.length}', style: BTypography.monoSmall()),
                        const Spacer(),
                        TextButton.icon(
                          onPressed: _closeAll,
                          icon: const Icon(Icons.close_fullscreen, size: 16),
                          label: const Text('Close all'),
                        ),
                        IconButton(
                          tooltip: 'Home',
                          onPressed: _openHome,
                          icon: const Icon(
                            Icons.add,
                            color: BColors.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView.separated(
                      padding: const EdgeInsets.all(BSpace.md),
                      itemCount: tabs.length,
                      separatorBuilder: (_, _) =>
                      const SizedBox(height: BSpace.sm),
                      itemBuilder: (context, index) {
                        final tab = tabs[index];
                        final current = _isCurrent(tab);
                        return InkWell(
                          onTap: () => _select(tab),
                          borderRadius: BRadius.md,
                          child: Container(
                            padding: const EdgeInsets.all(BSpace.md),
                            decoration: BoxDecoration(
                              color: current
                                  ? BColors.accentPurpleSoft.withValues(
                                alpha: 0.55,
                              )
                                  : BColors.surfaceContainerLow,
                              border: Border.all(
                                color: current
                                    ? BColors.primary
                                    : BColors.outlineSubtle,
                              ),
                              borderRadius: BRadius.md,
                            ),
                            child: Row(
                              children: [
                                SiteIcon(
                                  url: tab.kind == TabKind.web ? tab.url : '',
                                  fallbackIcon: _icon(tab.kind),
                                  fallbackColor: BColors.primary70,
                                  size: 40,
                                ),
                                const SizedBox(width: BSpace.sm),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                    CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        tab.title,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: BTypography.bodySmall(),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        _subtitle(tab),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: BTypography.bodySmallMuted(),
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Close tab',
                                  onPressed: () => _close(tab),
                                  icon: const Icon(
                                    Icons.close,
                                    size: 20,
                                    color: BColors.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}