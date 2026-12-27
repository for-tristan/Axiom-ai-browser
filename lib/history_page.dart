import 'package:flutter/material.dart';

import 'theme.dart';
import 'common.dart';
import 'data.dart';
import 'store.dart';
import 'tabs_manager.dart';
import 'site_icon.dart';
import 'main_menu_sheet.dart';

class HistoryPage extends StatefulWidget {
  const HistoryPage({super.key});

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  List<HistoryEntry> get _entries =>
      aggregateHistory(AppStore.instance.history);
  final TextEditingController _search = TextEditingController();
  String _range = 'All';
  final Set<String> _selected = <String>{};

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  List<HistoryEntry> get _visible {
    final q = _search.text.trim().toLowerCase();
    return _entries.where((entry) {
      final rangeMatch = switch (_range) {
        'All' => true,
        'Today' => entry.range == 'today',
        'Yesterday' => entry.range == 'yesterday',
        'Last 7 Days' =>
        entry.range == 'today' ||
            entry.range == 'yesterday' ||
            entry.range == 'week',
        _ => false,
      };
      final queryMatch =
          q.isEmpty ||
              entry.title.toLowerCase().contains(q) ||
              entry.url.toLowerCase().contains(q);
      return rangeMatch && queryMatch;
    }).toList();
  }

  List<_HistoryGroup> get _groups {
    final map = <String, List<HistoryEntry>>{};
    for (final entry in _visible) {
      map.putIfAbsent(entry.groupLabel, () => []).add(entry);
    }
    return map.entries.map((e) => _HistoryGroup(e.key, e.value)).toList();
  }

  // The list shown on screen is aggregated by URL (entry.id == entry.url),
  // so deleting must remove every stored visit of those URLs from the store.
  Future<void> _deleteSelected() async {
    final urls = _selected.toList();
    await AppStore.instance.deleteHistoryByUrls(urls);
    if (!mounted) return;
    setState(() => _selected.clear());
    _snack('History entries deleted');
  }

  Future<void> _removeOne(HistoryEntry entry) async {
    await AppStore.instance.deleteHistoryByUrls([entry.url]);
    if (!mounted) return;
    setState(() => _selected.remove(entry.id));
    _snack('Removed from history');
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
      );
  }

  void _showMenu() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: BColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => MainMenuSheet(
        onNewTab: () => TabRouter.goHome(Navigator.of(context)),
        onPrivateTab: () => TabRouter.openWeb(context, 'browser://private'),
        onBookmarks: () => TabRouter.openPage(context, TabKind.bookmarks),
        onHistory: () {},
        onDownloads: () => TabRouter.openPage(context, TabKind.downloads),
        onSettings: () => TabRouter.openPage(context, TabKind.settings),
        onClearData: _clearData,
      ),
    );
  }

  void _toggleSelect(HistoryEntry entry) {
    setState(() {
      if (!_selected.remove(entry.id)) _selected.add(entry.id);
    });
  }

  void _openHistory(HistoryEntry entry) {
    if (!(entry.url.startsWith('http://') ||
        entry.url.startsWith('https://'))) {
      _snack('This history entry is not a web page');
      return;
    }
    TabRouter.openWeb(context, entry.url);
  }

  Future<void> _clearData() async {
    final range = await showDialog<String>(
      context: context,
      builder: (context) => const ClearHistoryDialog(),
    );
    if (range == null) return;
    final ids = AppStore.instance.history
        .where((entry) {
      return switch (range) {
        'Today' => entry.range == 'today',
        'Today & Yesterday' =>
        entry.range == 'today' || entry.range == 'yesterday',
        'Last 7 Days' =>
        entry.range == 'today' ||
            entry.range == 'yesterday' ||
            entry.range == 'week',
        _ => true,
      };
    })
        .map((entry) => entry.id)
        .toList();
    await AppStore.instance.deleteHistory(ids);
    if (!mounted) return;
    setState(() => _selected.clear());
    _snack('Browsing history cleared');
  }

  int _countForRange(String range, Map<String, int> counts) {
    final key = switch (range) {
      'All' => 'All',
      'Today' => 'today',
      'Yesterday' => 'yesterday',
      'Last 7 Days' => 'week',
      _ => 'older',
    };
    return counts[key] ?? 0;
  }

  @override
  Widget build(BuildContext context) {
    final visible = _visible;
    final counts = historyRanges(_entries);

    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            BrowserTopBar(
              address: 'browser://history',
              onBack: () => Navigator.of(context).pop(),
              onMenu: _showMenu,
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(BSpace.md),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text('History', style: BTypography.headline()),
                        ),
                        Text(
                          '${_entries.length} entries',
                          style: BTypography.monoSmall(),
                        ),
                        const SizedBox(width: BSpace.sm),
                        TextButton.icon(
                          onPressed: _clearData,
                          icon: const Icon(Icons.delete_sweep, size: 18),
                          label: const Text('Clear Data'),
                        ),
                      ],
                    ),
                    const SizedBox(height: BSpace.sm),
                    TextField(
                      controller: _search,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        hintText: 'Search history...',
                        prefixIcon: const Icon(Icons.search, size: 20),
                        isDense: true,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 10,
                        ),
                      ),
                    ),
                    const SizedBox(height: BSpace.sm),
                    SizedBox(
                      height: 36,
                      child: ListView(
                        scrollDirection: Axis.horizontal,
                        children: [
                          for (final range in [
                            'All',
                            'Today',
                            'Yesterday',
                            'Last 7 Days',
                            'Older',
                          ])
                            Padding(
                              padding: const EdgeInsets.only(right: BSpace.xs),
                              child: _RangeChip(
                                label: range,
                                count: _countForRange(range, counts),
                                selected: _range == range,
                                onTap: () => setState(() => _range = range),
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (_selected.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(bottom: BSpace.sm),
                        child: BulkActionBar(
                          count: _selected.length,
                          onDelete: _deleteSelected,
                          onClose: () => setState(_selected.clear),
                        ),
                      ),
                    if (visible.isEmpty)
                      EmptyState(
                        icon: Icons.restart_alt,
                        title: 'No browsing history',
                        message:
                        'Pages you visit in Browser will appear here grouped by date, or adjust your search and time filter.',
                        action: FilledButton.icon(
                          onPressed: () {
                            setState(() {
                              _range = 'All';
                              _search.clear();
                              _selected.clear();
                            });
                          },
                          icon: const Icon(Icons.restart_alt),
                          label: const Text('Show All History'),
                        ),
                      )
                    else
                      for (final group in _groups) ...[
                        Padding(
                          padding: const EdgeInsets.only(
                            top: BSpace.md,
                            bottom: BSpace.xs,
                          ),
                          child: Text(
                            group.label,
                            style: BTypography.labelSmall(
                              color: BColors.onSurfaceVariant,
                            ),
                          ),
                        ),
                        for (final entry in group.entries)
                          _HistoryRow(
                            entry: entry,
                            selected: _selected.contains(entry.id),
                            onTap: () => _selected.isNotEmpty
                                ? _toggleSelect(entry)
                                : _openHistory(entry),
                            onLongPress: () => _toggleSelect(entry),
                            onRemove: () => _removeOne(entry),
                          ),
                      ],
                    const SizedBox(height: BSpace.xl),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HistoryGroup {
  _HistoryGroup(this.label, this.entries);
  final String label;
  final List<HistoryEntry> entries;
}

class _RangeChip extends StatelessWidget {
  const _RangeChip({
    required this.label,
    required this.count,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final int count;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: BSpace.md, vertical: 6),
        decoration: BoxDecoration(
          color: selected
              ? BColors.accentPurpleSoft
              : BColors.surfaceContainerLow,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: selected ? BColors.primary : BColors.outlineSubtle,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              label,
              style: BTypography.labelSmall(
                color: selected ? BColors.primary90 : BColors.onSurfaceVariant,
              ),
            ),
            const SizedBox(width: BSpace.xs),
            Text(
              '$count',
              style: BTypography.monoSmall(
                color: selected ? BColors.primary90 : BColors.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HistoryRow extends StatelessWidget {
  const _HistoryRow({
    required this.entry,
    required this.selected,
    required this.onTap,
    required this.onRemove,
    this.onLongPress,
  });

  final HistoryEntry entry;
  final bool selected;
  final VoidCallback onTap;
  final VoidCallback onRemove;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      borderRadius: BRadius.md,
      child: Container(
        margin: const EdgeInsets.only(bottom: BSpace.sm),
        padding: const EdgeInsets.all(BSpace.sm),
        decoration: bubbleDecoration(selected: selected),
        child: Row(
          children: [
            SiteIcon(
              url: entry.url,
              fallbackIcon: historyIcon(entry.icon),
              fallbackColor: BColors.primary70,
              size: 38,
              radius: 9,
            ),
            const SizedBox(width: BSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(entry.title, style: BTypography.bodySmall()),
                  const SizedBox(height: 2),
                  Text(
                    entry.url,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: BTypography.bodySmallMuted(),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Text(entry.time, style: BTypography.bodySmallMuted()),
                      const SizedBox(width: BSpace.sm),
                      Text(
                        '×${entry.visits}',
                        style: BTypography.bodySmallMuted(
                          color: BColors.neutral60,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (selected)
              Padding(
                padding: EdgeInsets.all(BSpace.sm),
                child: Icon(
                  Icons.check_circle,
                  size: 20,
                  color: BColors.primary,
                ),
              )
            else
              PopupMenuButton<String>(
                tooltip: 'More options',
                padding: EdgeInsets.zero,
                color: BColors.surfaceContainer,
                icon: Icon(
                  Icons.more_vert,
                  size: 18,
                  color: BColors.onSurfaceVariant,
                ),
                onSelected: (value) {
                  if (value == 'remove') onRemove();
                },
                itemBuilder: (context) => [
                  PopupMenuItem<String>(
                    value: 'remove',
                    child: Row(
                      children: [
                        Icon(
                          Icons.delete_outline,
                          size: 18,
                          color: BColors.onSurfaceVariant,
                        ),
                        const SizedBox(width: BSpace.sm),
                        Text(
                          'Remove from history',
                          style: BTypography.bodySmall(),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}

class ClearHistoryDialog extends StatefulWidget {
  const ClearHistoryDialog({super.key});

  @override
  State<ClearHistoryDialog> createState() => _ClearHistoryDialogState();
}

class _ClearHistoryDialogState extends State<ClearHistoryDialog> {
  String _range = 'All Time';

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Clear Browsing Data'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Choose a time range to permanently remove visited pages from your local browsing history.',
          ),
          const SizedBox(height: BSpace.md),
          DropdownButtonFormField<String>(
            value: _range,
            decoration: const InputDecoration(labelText: 'Time range'),
            items: const [
              DropdownMenuItem(value: 'Today', child: Text('Today')),
              DropdownMenuItem(
                value: 'Today & Yesterday',
                child: Text('Today & Yesterday'),
              ),
              DropdownMenuItem(
                value: 'Last 7 Days',
                child: Text('Last 7 Days'),
              ),
              DropdownMenuItem(value: 'All Time', child: Text('All Time')),
            ],
            onChanged: (value) {
              if (value != null) setState(() => _range = value);
            },
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_range),
          child: const Text('Clear History'),
        ),
      ],
    );
  }
}