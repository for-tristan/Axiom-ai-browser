import 'dart:io';

import 'package:flutter/material.dart';

import 'theme.dart';
import 'common.dart';
import 'data.dart';
import 'store.dart';
import 'download_manager.dart';
import 'main_menu_sheet.dart';
import 'tabs_manager.dart';

class DownloadsPage extends StatefulWidget {
  const DownloadsPage({super.key});

  @override
  State<DownloadsPage> createState() => _DownloadsPageState();
}

class _DownloadsPageState extends State<DownloadsPage> {
  List<Download> get _downloads => AppStore.instance.downloads;
  final TextEditingController _search = TextEditingController();
  String _filter = 'All';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  List<Download> _visibleFor(List<Download> items) {
    final q = _search.text.trim().toLowerCase();
    return items.where((download) {
      final filterMatch = switch (_filter) {
        'All' => true,
        'Downloading' => download.isActive,
        'Completed' => download.isCompleted,
        'Failed' => download.isFailed,
        _ => true,
      };
      final queryMatch =
          q.isEmpty ||
              download.name.toLowerCase().contains(q) ||
              download.size.toLowerCase().contains(q);
      return filterMatch && queryMatch;
    }).toList();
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
        onHistory: () => TabRouter.openPage(context, TabKind.history),
        onDownloads: () {},
        onSettings: () => TabRouter.openPage(context, TabKind.settings),
        onClearData: _clearHistory,
      ),
    );
  }

  Future<void> _openDownload(Download download) async {
    try {
      await DownloadManager.instance.open(download);
      _snack('Opening ${download.name}');
    } catch (error) {
      _snack('Could not open this file');
    }
  }

  Future<void> _deleteDownload(Download download) async {
    await DownloadManager.instance.delete(download);
    if (!mounted) return;
    setState(() {});
    _snack('Download removed');
  }

  Future<void> _clearHistory() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear History'),
        content: const Text('Are you sure you want to remove all downloads?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Keep'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await AppStore.instance.clearDownloads();
    if (!mounted) return;
    setState(() {});
    _snack('Download history cleared');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            BrowserTopBar(
              address: 'browser://downloads',
              onBack: () => Navigator.of(context).pop(),
              onMenu: _showMenu,
            ),
            Expanded(
              child: ListenableBuilder(
                listenable: AppStore.instance,
                builder: (context, _) {
                  final downloads = AppStore.instance.downloads;
                  final visible = _visibleFor(downloads);
                  final counts = downloadFilters(downloads);

                  return SingleChildScrollView(
                    padding: const EdgeInsets.all(BSpace.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Downloads',
                                style: BTypography.headline(),
                              ),
                            ),
                            Text(
                              '${downloads.length} files',
                              style: BTypography.monoSmall(),
                            ),
                            const SizedBox(width: BSpace.sm),
                            TextButton.icon(
                              onPressed: _clearHistory,
                              icon: const Icon(Icons.clear_all, size: 18),
                              label: const Text('Clear History'),
                            ),
                          ],
                        ),
                        const SizedBox(height: BSpace.sm),
                        TextField(
                          controller: _search,
                          onChanged: (_) => setState(() {}),
                          decoration: InputDecoration(
                            hintText: 'Search downloads...',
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
                              for (final filter in [
                                'All',
                                'Downloading',
                                'Completed',
                                'Failed',
                              ])
                                Padding(
                                  padding: const EdgeInsets.only(
                                    right: BSpace.xs,
                                  ),
                                  child: _FilterChip(
                                    label: filter,
                                    count: counts[filter] ?? 0,
                                    selected: _filter == filter,
                                    onTap: () =>
                                        setState(() => _filter = filter),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(height: BSpace.md),
                        IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              _SummaryCard(
                                label: 'Active Downloads',
                                value:
                                '${downloads.where((d) => d.isActive).length} active',
                                icon: Icons.download,
                              ),
                              const SizedBox(width: BSpace.sm),
                              _SummaryCard(
                                label: 'Completed Downloads',
                                value:
                                '${downloads.where((d) => !d.isActive).length} items',
                                icon: Icons.check_circle,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: BSpace.md),
                        if (visible.isEmpty)
                          EmptyState(
                            icon: Icons.download,
                            title: 'No downloads found',
                            message:
                            'Files you download in Browser will appear here with live progress, speed, and quick folder access.',
                            action: FilledButton.icon(
                              onPressed: () {
                                setState(() {
                                  _filter = 'All';
                                  _search.clear();
                                });
                              },
                              icon: const Icon(Icons.download),
                              label: const Text('Show All Downloads'),
                            ),
                          )
                        else ...[
                          if (_filter == 'All' || _filter == 'Downloading')
                            _DownloadSection(
                              title: 'Active Downloads',
                              entries:
                              visible.where((d) => d.isActive).toList(),
                              onPause: (id) =>
                                  DownloadManager.instance.pause(id),
                              onResume: (download) =>
                                  DownloadManager.instance.resume(download),
                              onOpen: _openDownload,
                              onRetry: (download) =>
                                  DownloadManager.instance.retry(download),
                              onDelete: _deleteDownload,
                            ),
                          if (_filter == 'All' || _filter == 'Completed')
                            _DownloadSection(
                              title: 'Completed Downloads',
                              entries: visible
                                  .where((d) => d.isCompleted)
                                  .toList(),
                              onPause: (id) =>
                                  DownloadManager.instance.pause(id),
                              onResume: (download) =>
                                  DownloadManager.instance.resume(download),
                              onOpen: _openDownload,
                              onRetry: (download) =>
                                  DownloadManager.instance.retry(download),
                              onDelete: _deleteDownload,
                            ),
                          if (_filter == 'All' || _filter == 'Failed')
                            _DownloadSection(
                              title: 'Failed Downloads',
                              entries:
                              visible.where((d) => d.isFailed).toList(),
                              onPause: (id) =>
                                  DownloadManager.instance.pause(id),
                              onResume: (download) =>
                                  DownloadManager.instance.resume(download),
                              onOpen: _openDownload,
                              onRetry: (download) =>
                                  DownloadManager.instance.retry(download),
                              onDelete: _deleteDownload,
                            ),
                        ],
                        const SizedBox(height: BSpace.xl),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({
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

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({
    required this.label,
    required this.value,
    required this.icon,
  });

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(BSpace.md),
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          border: Border.all(color: BColors.outlineSubtle),
          borderRadius: BRadius.md,
        ),
        child: Row(
          children: [
            Icon(icon, size: 20, color: BColors.primary70),
            const SizedBox(width: BSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: BTypography.bodySmallMuted()),
                  Text(value, style: BTypography.title()),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DownloadSection extends StatelessWidget {
  const _DownloadSection({
    required this.title,
    required this.entries,
    required this.onPause,
    required this.onResume,
    required this.onOpen,
    required this.onRetry,
    required this.onDelete,
  });

  final String title;
  final List<Download> entries;
  final ValueChanged<String> onPause;
  final ValueChanged<Download> onResume;
  final ValueChanged<Download> onOpen;
  final ValueChanged<Download> onRetry;
  final ValueChanged<Download> onDelete;

  @override
  Widget build(BuildContext context) {
    if (entries.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: BSpace.md, bottom: BSpace.xs),
          child: Text(
            title,
            style: BTypography.labelSmall(color: BColors.onSurfaceVariant),
          ),
        ),
        for (final download in entries)
          _DownloadRow(
            download: download,
            onPause: onPause,
            onResume: onResume,
            onOpen: onOpen,
            onRetry: onRetry,
            onDelete: onDelete,
          ),
      ],
    );
  }
}

class _DownloadRow extends StatelessWidget {
  const _DownloadRow({
    required this.download,
    required this.onPause,
    required this.onResume,
    required this.onOpen,
    required this.onRetry,
    required this.onDelete,
  });

  final Download download;
  final ValueChanged<String> onPause;
  final ValueChanged<Download> onResume;
  final ValueChanged<Download> onOpen;
  final ValueChanged<Download> onRetry;
  final ValueChanged<Download> onDelete;

  /// The picture itself for downloaded images, otherwise the file type icon.
  Widget _thumbnail(Color color) {
    final icon = Icon(downloadIcon(download.icon), size: 22, color: color);
    final path = download.filePath;
    final isImage = RegExp(
      r'\.(png|jpe?g|gif|webp|bmp)$',
      caseSensitive: false,
    ).hasMatch(path ?? '');
    if (path == null || !isImage || !download.isCompleted) return icon;
    return Image.file(
      File(path),
      width: 40,
      height: 40,
      fit: BoxFit.cover,
      cacheWidth: 160,
      errorBuilder: (_, _, _) => icon,
    );
  }

  @override
  Widget build(BuildContext context) {
    final color = switch (download.status) {
      'completed' => BColors.primary70,
      'failed' => const Color(0xFFFF6B6B),
      _ => BColors.primary,
    };
    return Container(
      margin: const EdgeInsets.only(bottom: BSpace.sm),
      padding: const EdgeInsets.all(BSpace.md),
      decoration: BoxDecoration(
        color: BColors.surfaceContainerLow,
        border: Border.all(color: BColors.outlineSubtle),
        borderRadius: BRadius.md,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  width: 40,
                  height: 40,
                  color: color.withValues(alpha: 0.12),
                  child: _thumbnail(color),
                ),
              ),
              const SizedBox(width: BSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      download.name,
                      style: BTypography.bodySmall(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${download.downloadedLabel} of ${download.size}',
                      style: BTypography.bodySmallMuted(),
                    ),
                  ],
                ),
              ),
              if (download.isActive)
                IconButton(
                  onPressed: () => download.status == 'paused'
                      ? onResume(download)
                      : onPause(download.id),
                  icon: Icon(
                    download.status == 'paused'
                        ? Icons.play_arrow
                        : Icons.pause,
                    size: 20,
                    color: BColors.onSurfaceVariant,
                  ),
                )
              else if (download.isCompleted)
                IconButton(
                  onPressed: () => onOpen(download),
                  icon: Icon(
                    Icons.open_in_new,
                    size: 20,
                    color: BColors.onSurfaceVariant,
                  ),
                )
              else if (download.isFailed)
                  IconButton(
                    onPressed: () => onRetry(download),
                    icon: Icon(
                      Icons.refresh,
                      size: 20,
                      color: BColors.onSurfaceVariant,
                    ),
                  ),
              IconButton(
                onPressed: () => onDelete(download),
                icon: Icon(
                  Icons.delete_outline,
                  size: 20,
                  color: BColors.onSurfaceVariant,
                ),
              ),
            ],
          ),
          const SizedBox(height: BSpace.sm),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: (download.progress / 100).clamp(0, 1),
              minHeight: 6,
              color: color,
              backgroundColor: BColors.neutral20,
            ),
          ),
          const SizedBox(height: BSpace.xs),
          Row(
            children: [
              Expanded(
                child: Text(
                  download.status == 'completed'
                      ? 'Completed'
                      : download.status == 'failed'
                      ? 'Failed'
                      : download.status == 'paused'
                      ? 'Paused'
                      : download.remaining ?? 'Downloading',
                  style: BTypography.bodySmallMuted(),
                ),
              ),
              Text(
                '${download.progress.round()}%',
                style: BTypography.bodySmallMuted(),
              ),
            ],
          ),
          if (download.speed != null || download.error != null) ...[
            const SizedBox(height: 2),
            Text(
              download.error ?? '${download.speed} · ${download.date}',
              style: BTypography.bodySmallMuted(color: BColors.neutral60),
            ),
          ] else
            Text(
              download.date,
              style: BTypography.bodySmallMuted(color: BColors.neutral60),
            ),
        ],
      ),
    );
  }
}