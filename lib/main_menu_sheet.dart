import 'package:flutter/material.dart';

import 'theme.dart';

class MainMenuSheet extends StatelessWidget {
  const MainMenuSheet({
    super.key,
    required this.onNewTab,
    required this.onPrivateTab,
    required this.onBookmarks,
    required this.onHistory,
    required this.onDownloads,
    required this.onSettings,
    required this.onClearData,
  });

  final VoidCallback onNewTab;
  final VoidCallback onPrivateTab;
  final VoidCallback onBookmarks;
  final VoidCallback onHistory;
  final VoidCallback onDownloads;
  final VoidCallback onSettings;
  final VoidCallback onClearData;

  void _run(BuildContext context, VoidCallback action) {
    Navigator.of(context).pop();
    action();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.only(bottom: BSpace.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  BSpace.md,
                  BSpace.sm,
                  BSpace.md,
                  BSpace.sm,
                ),
                child: Row(
                  children: [
                    _MenuIconButton(Icons.arrow_back, () {}),
                    _MenuIconButton(Icons.arrow_forward, () {}),
                    _MenuIconButton(Icons.refresh, () {}),
                    _MenuIconButton(Icons.ios_share, () {}),
                    const Spacer(),
                  ],
                ),
              ),
              const Divider(height: 1, color: BColors.outlineSubtle),
              _MenuSection('Tabs & Windows', [
                _MenuRow(
                  icon: Icons.tab,
                  title: 'New Tab',
                  highlighted: true,
                  onTap: () => _run(context, onNewTab),
                ),
                _MenuRow(
                  icon: Icons.visibility_off,
                  title: 'New Private Tab',
                  onTap: () => _run(context, onPrivateTab),
                ),
              ]),
              _MenuSection('Library, Extensions, Security & Data', [
                _MenuRow(
                  icon: Icons.bookmarks,
                  title: 'Bookmarks',
                  trailing: const Icon(
                    Icons.chevron_right,
                    size: 18,
                    color: BColors.onSurfaceVariant,
                  ),
                  onTap: () => _run(context, onBookmarks),
                ),
                _MenuRow(
                  icon: Icons.history,
                  title: 'History',
                  trailing: const Icon(
                    Icons.chevron_right,
                    size: 18,
                    color: BColors.onSurfaceVariant,
                  ),
                  onTap: () => _run(context, onHistory),
                ),
                _MenuRow(
                  icon: Icons.download,
                  title: 'Downloads',
                  trailing: const Icon(
                    Icons.chevron_right,
                    size: 18,
                    color: BColors.onSurfaceVariant,
                  ),
                  onTap: () => _run(context, onDownloads),
                ),
                _MenuRow(icon: Icons.extension, title: 'Extensions'),
                _MenuRow(icon: Icons.key, title: 'Password Manager'),
                _MenuRow(
                  icon: Icons.delete_sweep,
                  title: 'Clear Browsing Data',
                  onTap: () => _run(context, onClearData),
                ),
              ]),
              _MenuSection('Zoom', [
                _MenuRow(
                  icon: Icons.zoom_in,
                  title: 'Text Size',
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        visualDensity: VisualDensity.compact,
                        iconSize: 18,
                        tooltip: 'Decrease text size',
                        onPressed: () {},
                        icon: const Icon(
                          Icons.remove,
                          size: 18,
                          color: BColors.onSurfaceVariant,
                        ),
                      ),
                      Text('100%', style: BTypography.bodySmallMuted()),
                      IconButton(
                        visualDensity: VisualDensity.compact,
                        iconSize: 18,
                        tooltip: 'Increase text size',
                        onPressed: () {},
                        icon: const Icon(
                          Icons.add,
                          size: 18,
                          color: BColors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ]),
              _MenuSection('More Tools', [
                _MenuRow(icon: Icons.find_in_page, title: 'Find in Page'),
                _MenuRow(icon: Icons.translate, title: 'Translate'),
                _MenuRow(
                  icon: Icons.desktop_windows,
                  title: 'Request Desktop Site',
                ),
              ]),
              _MenuSection('Settings', [
                _MenuRow(
                  icon: Icons.settings,
                  title: 'Settings',
                  onTap: () => _run(context, onSettings),
                ),
              ]),
            ],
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
    this.highlighted = false,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final Widget? trailing;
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
              ? BColors.accentPurpleSoft.withValues(alpha: 90)
              : null,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            Icon(
              icon,
              size: 20,
              color: highlighted ? BColors.primary : BColors.onSurfaceVariant,
            ),
            const SizedBox(width: BSpace.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: BTypography.bodySmall(
                      color: highlighted
                          ? BColors.onSurface
                          : BColors.onSurface,
                    ),
                  ),
                ],
              ),
            ),
            if (trailing != null) trailing!,
          ],
        ),
      ),
    );
  }
}

class _MenuIconButton extends StatelessWidget {
  const _MenuIconButton(this.icon, this.onTap);

  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      onPressed: onTap,
      icon: Icon(icon, color: BColors.onSurfaceVariant),
      iconSize: 20,
    );
  }
}
