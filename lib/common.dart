import 'package:flutter/material.dart';

import 'axiom_mascot.dart';

import 'tabs_manager.dart';
import 'tabs_page.dart';
import 'search_suggestions.dart';
import 'theme.dart';

/// Live tab counter. Shows how many tabs are open and opens the tabs page.
class TabCounterButton extends StatelessWidget {
  const TabCounterButton({super.key});

  @override
  Widget build(BuildContext context) {
    final args = ModalRoute.of(context)?.settings.arguments;
    final currentTabId = args is String ? args : null;

    return ListenableBuilder(
      listenable: TabsManager.instance,
      builder: (context, _) {
        final count = TabsManager.instance.count;
        return Tooltip(
          message: 'Tabs',
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => TabsPage(currentTabId: currentTabId),
                ),
              );
            },
            child: Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: BColors.surface,
                border: Border.all(color: BColors.outlineSubtle),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Center(
                child: Text(
                  count > 99 ? '99+' : '$count',
                  style: BTypography.monoSmall(color: BColors.onSurface),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class BrowserTopBar extends StatelessWidget {
  const BrowserTopBar({
    super.key,
    required this.address,
    this.onBack,
    this.onMenu,
    this.onBookmark,
    this.bookmarked = false,
    this.showBack = true,
    this.showTabCounter = true,
    this.addressController,
    this.onAddressSubmitted,
    this.onAi,
  });

  final String address;
  final VoidCallback? onBack;
  final VoidCallback? onMenu;
  final VoidCallback? onBookmark;
  final bool bookmarked;
  final bool showBack;
  final bool showTabCounter;
  final TextEditingController? addressController;
  final ValueChanged<String>? onAddressSubmitted;

  /// Optional AI Assistant button (opens the full-screen AI chat).
  final VoidCallback? onAi;

  @override
  Widget build(BuildContext context) {
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.1,
      child: Container(
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          border: Border(bottom: BorderSide(color: BColors.outlineSubtle)),
        ),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: BSpace.md,
              vertical: 6,
            ),
            child: Row(
              children: [
                if (showBack)
                  BToolbarButton(
                    icon: Icons.arrow_back,
                    onTap: onBack,
                    tooltip: 'Back',
                    color: BColors.onSurfaceVariant,
                    size: 34,
                  ),
                const SizedBox(width: BSpace.xs),
                Expanded(
                  child: Container(
                    height: 36,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: BColors.surface,
                      border: Border.all(color: BColors.outlineSubtle),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.lock_outline,
                          size: 16,
                          color: BColors.primary70,
                        ),
                        const SizedBox(width: BSpace.xs),
                        Expanded(
                          child: addressController != null
                              ? LiveSearch(
                            controller: addressController!,
                            onSelected: (value) => onAddressSubmitted?.call(value),
                            builder: (focusNode) => TextField(
                              focusNode: focusNode,
                              controller: addressController,
                              textInputAction: TextInputAction.go,
                              onSubmitted: (value) =>
                                  onAddressSubmitted?.call(value),
                              style: BTypography.bodySmall(
                                color: BColors.onSurface,
                              ),
                              decoration: const InputDecoration(
                                isDense: true,
                                border: InputBorder.none,
                                contentPadding: EdgeInsets.zero,
                                hintText: 'Search or enter website',
                              ),
                            ),
                          )
                              : Text(
                            address,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: BTypography.bodySmall(
                              color: BColors.onSurface,
                            ),
                          ),
                        ),
                        if (onBookmark != null) ...[
                          const SizedBox(width: BSpace.xs),
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            iconSize: 20,
                            tooltip: 'Bookmark this page',
                            onPressed: onBookmark,
                            icon: Icon(
                              bookmarked ? Icons.star : Icons.star_border,
                              size: 20,
                              color: bookmarked
                                  ? BColors.primary
                                  : BColors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                if (onAi != null) ...[
                  const SizedBox(width: BSpace.xs),
                  BToolbarButton(
                    icon: Icons.circle,
                    iconWidget: const AxiomMascot(size: 22, animate: false),
                    onTap: onAi,
                    tooltip: 'AI Assistant',
                    color: BColors.primary,
                    size: 34,
                  ),
                ],
                if (showTabCounter) ...[
                  const SizedBox(width: BSpace.xs),
                  const TabCounterButton(),
                ],
                const SizedBox(width: BSpace.xs),
                BToolbarButton(
                  icon: Icons.more_vert,
                  onTap: onMenu,
                  tooltip: 'Main menu',
                  color: BColors.onSurfaceVariant,
                  size: 34,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class HomeTopBar extends StatelessWidget {
  const HomeTopBar({
    super.key,
    required this.addressController,
    required this.onSearch,
    this.onBookmark,
    this.bookmarked = false,
    this.onMenu,
    this.onAi,
  });

  final TextEditingController addressController;
  final VoidCallback onSearch;
  final VoidCallback? onBookmark;
  final bool bookmarked;
  final VoidCallback? onMenu;
  final VoidCallback? onAi;

  @override
  Widget build(BuildContext context) {
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.1,
      child: Container(
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          border: Border(bottom: BorderSide(color: BColors.outlineSubtle)),
        ),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: BSpace.md,
              vertical: 6,
            ),
            child: Row(
              children: [
                Expanded(
                  child: Container(
                    height: 36,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: BColors.surface,
                      border: Border.all(color: BColors.outlineSubtle),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.lock_outline,
                          size: 16,
                          color: BColors.primary70,
                        ),
                        const SizedBox(width: BSpace.xs),
                        Expanded(
                          child: TextField(
                            controller: addressController,
                            textInputAction: TextInputAction.go,
                            onSubmitted: (_) => onSearch(),
                            style: BTypography.bodySmall(
                              color: BColors.onSurface,
                            ),
                            decoration: const InputDecoration(
                              isDense: true,
                              border: InputBorder.none,
                              contentPadding: EdgeInsets.zero,
                              hintText: 'Search or enter website',
                            ),
                          ),
                        ),
                        if (onBookmark != null)
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            iconSize: 20,
                            tooltip: 'Bookmark this page',
                            onPressed: onBookmark,
                            icon: Icon(
                              bookmarked ? Icons.star : Icons.star_border,
                              size: 20,
                              color: bookmarked
                                  ? BColors.primary
                                  : BColors.onSurfaceVariant,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: BSpace.sm),
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: BColors.accentPurpleSoft.withValues(alpha: 0.78),
                    border: Border.all(
                      color: BColors.primary.withValues(alpha: 0.55),
                    ),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: IconButton(
                    onPressed: onAi,
                    icon: const AxiomMascot(size: 24, animate: false),
                  ),
                ),
                const SizedBox(width: BSpace.sm),
                const TabCounterButton(),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class BrowserBottomBar extends StatelessWidget {
  const BrowserBottomBar({
    super.key,
    this.onBack,
    this.onForward,
    this.onRefresh,
    this.onBookmarks,
    this.onMenu,
  });

  final VoidCallback? onBack;
  final VoidCallback? onForward;
  final VoidCallback? onRefresh;
  final VoidCallback? onBookmarks;
  final VoidCallback? onMenu;

  @override
  Widget build(BuildContext context) {
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.1,
      child: Container(
        height: 72,
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          border: Border(top: BorderSide(color: BColors.outlineSubtle)),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: BSpace.sm),
            child: Row(
              children: [
                Expanded(
                  child: Center(
                    child: _barIcon(Icons.arrow_back, onBack, 'Back'),
                  ),
                ),
                Expanded(
                  child: Center(
                    child: _barIcon(Icons.arrow_forward, onForward, 'Forward'),
                  ),
                ),
                Expanded(
                  child: Center(
                    child: _barIcon(Icons.refresh, onRefresh, 'Reload'),
                  ),
                ),
                Expanded(
                  child: Center(
                    child: _barIcon(Icons.bookmarks, onBookmarks, 'Bookmarks'),
                  ),
                ),
                Expanded(
                  child: Center(
                    child: _barIcon(Icons.more_vert, onMenu, 'Main menu'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _barIcon(IconData icon, VoidCallback? onTap, String tooltip) {
    return IconButton(
      tooltip: tooltip,
      onPressed: onTap,
      icon: Icon(icon, color: BColors.onSurfaceVariant),
    );
  }
}

class SectionCard extends StatelessWidget {
  const SectionCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(BSpace.lg),
    this.gap = BSpace.md,
  });

  final Widget child;
  final EdgeInsets padding;
  final double gap;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: BColors.surfaceContainerLow.withValues(alpha: 0.82),
        border: Border.all(color: BColors.outlineSubtle),
        borderRadius: BRadius.md,
      ),
      child: child,
    );
  }
}

class SettingTitle extends StatelessWidget {
  const SettingTitle(this.title, {super.key});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Text(title, style: BTypography.title());
  }
}

class SettingBody extends StatelessWidget {
  const SettingBody(this.body, {super.key});

  final String body;

  @override
  Widget build(BuildContext context) {
    return Text(body, style: BTypography.bodySmallMuted());
  }
}

class RadioOption extends StatelessWidget {
  const RadioOption({
    super.key,
    required this.title,
    this.selected = false,
    this.onTap,
  });

  final String title;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BRadius.md,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: BSpace.xs),
        child: Row(
          children: [
            Container(
              width: 18,
              height: 18,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: selected ? BColors.primary : BColors.onSurfaceVariant,
                  width: 2,
                ),
              ),
              child: selected
                  ? Center(
                child: Container(
                  width: 6,
                  height: 6,
                  decoration: BoxDecoration(
                    color: BColors.primary,
                    shape: BoxShape.circle,
                  ),
                ),
              )
                  : null,
            ),
            const SizedBox(width: BSpace.md),
            Expanded(child: Text(title, style: BTypography.body())),
          ],
        ),
      ),
    );
  }
}

class ToggleRow extends StatelessWidget {
  const ToggleRow({
    super.key,
    required this.title,
    required this.subtitle,
    required this.value,
    required this.onChanged,
  });

  final String title;
  final String subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: BTypography.body()),
              const SizedBox(height: 2),
              Text(subtitle, style: BTypography.bodySmallMuted()),
            ],
          ),
        ),
        Switch(
          value: value,
          onChanged: onChanged,
          activeColor: BColors.primary,
        ),
      ],
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.action,
  });

  final IconData icon;
  final String title;
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: BSpace.xl,
          vertical: BSpace.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 40, color: BColors.onSurfaceVariant),
            const SizedBox(height: BSpace.md),
            Text(title, style: BTypography.title()),
            const SizedBox(height: BSpace.xs),
            Text(
              message,
              textAlign: TextAlign.center,
              style: BTypography.bodySmallMuted(),
            ),
            if (action != null) ...[const SizedBox(height: BSpace.md), action!],
          ],
        ),
      ),
    );
  }
}

class BulkActionBar extends StatelessWidget {
  const BulkActionBar({
    super.key,
    required this.count,
    this.onMove,
    required this.onDelete,
    required this.onClose,
  });

  final int count;
  final VoidCallback? onMove;
  final VoidCallback onDelete;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.1,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: BSpace.md,
          vertical: BSpace.sm,
        ),
        decoration: BoxDecoration(
          color: BColors.accentPurpleSoft.withValues(alpha: 0.55),
          border: Border.all(color: BColors.primary.withValues(alpha: 0.31)),
          borderRadius: BRadius.md,
        ),
        child: Row(
          children: [
            Text(
              '$count selected',
              style: BTypography.labelSmall(color: BColors.primary90),
            ),
            const Spacer(),
            if (onMove != null)
              TextButton(onPressed: onMove, child: const Text('Move')),
            TextButton(onPressed: onDelete, child: const Text('Delete')),
            IconButton(
              onPressed: onClose,
              icon: const Icon(Icons.close, size: 18),
              color: BColors.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}

class PageHeader extends StatelessWidget {
  const PageHeader({
    super.key,
    required this.title,
    required this.subtitle,
    this.actions,
  });

  final String title;
  final String subtitle;
  final List<Widget>? actions;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(title, style: BTypography.headline())),
            if (actions != null) ...actions!,
          ],
        ),
        const SizedBox(height: BSpace.xs),
        Text(subtitle, style: BTypography.bodySmallMuted()),
      ],
    );
  }
}