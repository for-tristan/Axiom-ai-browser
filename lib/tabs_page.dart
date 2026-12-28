import 'package:flutter/material.dart';

import 'axiom_mascot.dart';

import 'ai_chat.dart';
import 'site_icon.dart';
import 'tabs_manager.dart';
import 'theme.dart';

class TabsPage extends StatefulWidget {
  const TabsPage({super.key, this.currentTabId});

  final String? currentTabId;

  @override
  State<TabsPage> createState() => _TabsPageState();
}

class _TabsPageState extends State<TabsPage> {
  static const String _homeUrl = 'browser://home';
  final TabsManager _manager = TabsManager.instance;
  final TextEditingController _searchController = TextEditingController();
  String _query = '';
  bool _dirty = false;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _openHomeNewTab() {
    final hasHome = _manager.tabs.any((t) => t.kind == TabKind.home);
    if (!hasHome) {
      _manager.create(TabKind.home, title: 'Home', url: _homeUrl);
    }
    TabRouter.goHome(Navigator.of(context));
  }

  void _openPrivateTab() {
    TabRouter.openWeb(context, 'browser://private');
  }

  bool _isCurrent(BrowserTab tab) {
    if (widget.currentTabId == null) return tab.kind == TabKind.home;
    return tab.id == widget.currentTabId;
  }

  String _subtitleFor(BrowserTab tab) {
    if (tab.url.trim().isNotEmpty) return tab.url.trim();
    return switch (tab.kind) {
      TabKind.home => 'browser://home',
      TabKind.web => 'browser://newtab',
      TabKind.settings => 'browser://settings',
      TabKind.history => 'browser://history',
      TabKind.bookmarks => 'browser://bookmarks',
      TabKind.downloads => 'browser://downloads',
    };
  }

  String _domainFor(String url) {
    final clean = url.replaceFirst(RegExp(r'^https?://'), '');
    final host = clean.split('/').first.trim();
    return host.isEmpty ? url : host;
  }

  void _selectTab(BrowserTab tab) {
    final nav = Navigator.of(context);
    if (!_dirty && _isCurrent(tab)) {
      nav.pop();
      return;
    }
    if (tab.kind == TabKind.home || tab.url == _homeUrl) {
      TabRouter.goHome(nav);
      return;
    }
    TabRouter.switchTo(nav, tab);
  }

  void _closeTab(String id) {
    _dirty = true;
    _manager.close(id);
  }

  void _closeAllTabs() {
    _manager.closeAll();
    TabRouter.goHome(Navigator.of(context));
  }

  IconData _iconFor(BrowserTab tab, String subtitle) {
    if (subtitle == 'browser://private') return Icons.visibility_off_outlined;
    return switch (tab.kind) {
      TabKind.home => Icons.home_outlined,
      TabKind.web => Icons.language,
      TabKind.settings => Icons.settings_outlined,
      TabKind.history => Icons.history,
      TabKind.bookmarks => Icons.bookmarks_outlined,
      TabKind.downloads => Icons.download_outlined,
    };
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        child: ListenableBuilder(
          listenable: _manager,
          builder: (context, _) {
            final allTabs = _manager.tabs;
            final q = _query.trim().toLowerCase();
            final tabs = q.isEmpty
                ? allTabs
                : allTabs.where((t) {
              final title = t.title.toLowerCase();
              final sub = _subtitleFor(t).toLowerCase();
              return title.contains(q) || sub.contains(q);
            }).toList();

            return Column(
              children: [
                _buildTopBar(context, allTabs.length),
                _buildSearchField(),
                Expanded(
                  child: tabs.isEmpty
                      ? _buildEmptyState()
                      : GridView.builder(
                    padding: const EdgeInsets.all(BSpace.md),
                    gridDelegate:
                    SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisSpacing: BSpace.md,
                      crossAxisSpacing: BSpace.md,
                      childAspectRatio:
                      0.74 / MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 2.0),
                    ),
                    itemCount: tabs.length,
                    itemBuilder: (context, index) {
                      final tab = tabs[index];
                      final subtitle = _subtitleFor(tab);
                      final isHome =
                          tab.kind == TabKind.home || subtitle == _homeUrl;
                      return _TabPreviewCard(
                        title: tab.title,
                        subtitle: subtitle,
                        domain: _domainFor(subtitle),
                        icon: _iconFor(tab, subtitle),
                        isWeb: tab.kind == TabKind.web,
                        isHome: isHome,
                        isSelected: _isCurrent(tab),
                        onTap: () => _selectTab(tab),
                        onClose: () => _closeTab(tab.id),
                      );
                    },
                  ),
                ),
                _buildBottomBar(),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _buildTopBar(BuildContext context, int count) {
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.1,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: BSpace.md,
          vertical: BSpace.sm,
        ),
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          border: Border(bottom: BorderSide(color: BColors.outlineSubtle)),
        ),
        child: Row(
          children: [
            IconButton(
              onPressed: () => Navigator.of(context).pop(),
              tooltip: 'Back',
              icon: Icon(
                Icons.arrow_back,
                size: 20,
                color: BColors.onSurfaceVariant,
              ),
            ),
            const SizedBox(width: BSpace.xs),
            Expanded(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Row(
                  children: [
                    Text('Open Tabs', style: BTypography.title()),
                    const SizedBox(width: BSpace.xs),
                    Text('$count open', style: BTypography.bodySmallMuted()),
                  ],
                ),
              ),
            ),
            IconButton(
              tooltip: 'AI Assistant',
              visualDensity: VisualDensity.compact,
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const AiChatPage()),
              ),
              icon: const AxiomMascot(size: 24, animate: false),
            ),
            TextButton.icon(
              onPressed: count == 0 ? null : _closeAllTabs,
              icon: const Icon(Icons.close_fullscreen, size: 16),
              label: const Text('Close all'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSearchField() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(BSpace.md, BSpace.sm, BSpace.md, 0),
      child: TextField(
        controller: _searchController,
        onChanged: (value) => setState(() => _query = value),
        decoration: InputDecoration(
          isDense: true,
          hintText: 'Search your tabs',
          prefixIcon: const Icon(Icons.search, size: 18),
          suffixIcon: _query.isEmpty
              ? null
              : IconButton(
            onPressed: () {
              _searchController.clear();
              setState(() => _query = '');
            },
            icon: const Icon(Icons.close, size: 16),
          ),
          filled: true,
          fillColor: BColors.surfaceContainerLow,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: BorderSide(color: BColors.outlineSubtle),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: BorderSide(color: BColors.outlineSubtle),
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(BSpace.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.tab_unselected,
              size: 40,
              color: BColors.onSurfaceVariant,
            ),
            const SizedBox(height: BSpace.sm),
            Text('No matching tabs', style: BTypography.title()),
            const SizedBox(height: BSpace.xs),
            Text(
              'Tap New Tab to open Home.',
              style: BTypography.bodySmallMuted(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBottomBar() {
    return Container(
      padding: const EdgeInsets.all(BSpace.md),
      decoration: BoxDecoration(
        color: BColors.surfaceContainerLow,
        border: Border(top: BorderSide(color: BColors.outlineSubtle)),
      ),
      child: Row(
        children: [
          Expanded(
            child: FilledButton.icon(
              onPressed: _openHomeNewTab,
              icon: const Icon(Icons.add_box_outlined, size: 18),
              label: const Text('New Tab'),
            ),
          ),
          const SizedBox(width: BSpace.sm),
          Expanded(
            child: OutlinedButton.icon(
              onPressed: _openPrivateTab,
              icon: const Icon(Icons.visibility_off_outlined, size: 18),
              label: const Text('Private'),
            ),
          ),
        ],
      ),
    );
  }
}

class _TabPreviewCard extends StatelessWidget {
  const _TabPreviewCard({
    required this.title,
    required this.subtitle,
    required this.domain,
    required this.icon,
    required this.isWeb,
    required this.isHome,
    required this.isSelected,
    required this.onTap,
    required this.onClose,
  });

  final String title;
  final String subtitle;
  final String domain;
  final IconData icon;
  final bool isWeb;
  final bool isHome;
  final bool isSelected;
  final VoidCallback onTap;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final headerColor = isSelected
        ? BColors.primary
        : BColors.surfaceContainerLow;
    final headerTextColor = isSelected
        ? BColors.onPrimary
        : BColors.onSurface;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        decoration: BoxDecoration(
          color: isSelected
              ? BColors.primary.withValues(alpha: 0.16)
              : BColors.surfaceContainerLow,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: isSelected ? BColors.primary : BColors.outlineSubtle,
            width: isSelected ? 2 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          children: [
            Container(
              color: headerColor,
              padding: const EdgeInsets.symmetric(
                horizontal: BSpace.sm,
                vertical: 8,
              ),
              child: Row(
                children: [
                  Icon(icon, size: 16, color: headerTextColor),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: BTypography.labelSmall(color: headerTextColor),
                    ),
                  ),
                  InkWell(
                    onTap: onClose,
                    borderRadius: BorderRadius.circular(12),
                    child: Padding(
                      padding: const EdgeInsets.all(2),
                      child: Icon(
                        Icons.close,
                        size: 16,
                        color: headerTextColor,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: _buildSmartPreview(),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSmartPreview() {
    if (isHome) {
      return Container(
        width: double.infinity,
        color: BColors.surface,
        padding: const EdgeInsets.all(10),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const AxiomMascot(size: 26, animate: false),
            const SizedBox(height: 8),
            Container(
              height: 26,
              padding: const EdgeInsets.symmetric(horizontal: 8),
              decoration: BoxDecoration(
                color: BColors.surfaceContainerLow,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: BColors.outlineSubtle),
              ),
              alignment: Alignment.centerLeft,
              child: Text(
                'Ask AI or search...',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: BTypography.bodySmallMuted(),
              ),
            ),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                CircleAvatar(radius: 10, backgroundColor: BColors.surfaceContainerHigh),
                CircleAvatar(radius: 10, backgroundColor: BColors.surfaceContainerHigh),
                CircleAvatar(radius: 10, backgroundColor: BColors.surfaceContainerHigh),
              ],
            ),
          ],
        ),
      );
    }

    return Container(
      width: double.infinity,
      color: BColors.surface,
      padding: const EdgeInsets.all(10),
      child: Column(
        children: [
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
            decoration: BoxDecoration(
              color: BColors.surfaceContainerLow,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: BColors.outlineSubtle),
            ),
            child: Text(
              subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: BTypography.monoSmall(color: BColors.onSurfaceVariant),
            ),
          ),
          const Spacer(),
          SiteIcon(
            url: isWeb ? subtitle : '',
            fallbackIcon: icon,
            fallbackColor: BColors.primary,
            size: 44,
          ),
          const SizedBox(height: 8),
          Text(
            domain,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: BTypography.labelSmall(color: BColors.onSurface),
          ),
          const SizedBox(height: 2),
          Text(
            isWeb ? 'Tap to resume page' : 'Browser view',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: BTypography.bodySmallMuted(),
          ),
          const Spacer(),
        ],
      ),
    );
  }
}