import 'package:flutter/material.dart';

import 'theme.dart';
import 'common.dart';
import 'data.dart';
import 'store.dart';
import 'tabs_manager.dart';
import 'site_icon.dart';
import 'main_menu_sheet.dart';

class BookmarksPage extends StatefulWidget {
  const BookmarksPage({super.key});

  @override
  State<BookmarksPage> createState() => _BookmarksPageState();
}

class _BookmarksPageState extends State<BookmarksPage> {
  List<Bookmark> get _bookmarks => AppStore.instance.bookmarks;
  final TextEditingController _search = TextEditingController();
  String _folder = 'All';
  bool _grid = true;
  final Set<String> _selected = <String>{};

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  List<Bookmark> get _visible {
    final q = _search.text.trim().toLowerCase();
    return _bookmarks.where((b) {
      final folderMatch = _folder == 'All' || b.folder == _folder;
      final queryMatch =
          q.isEmpty ||
              b.title.toLowerCase().contains(q) ||
              b.domain.toLowerCase().contains(q);
      return folderMatch && queryMatch;
    }).toList();
  }

  void _toggleSelect(Bookmark bookmark) {
    setState(() {
      if (!_selected.remove(bookmark.id)) {
        _selected.add(bookmark.id);
      }
    });
  }

  Future<void> _deleteSelected() async {
    final ids = _selected.toList();
    await AppStore.instance.deleteBookmarks(ids);
    if (!mounted) return;
    setState(() {
      _selected.clear();
    });
    _snack('Bookmarks deleted');
  }

  Future<void> _removeOne(Bookmark bookmark) async {
    await AppStore.instance.deleteBookmarks([bookmark.id]);
    if (!mounted) return;
    setState(() {
      _selected.remove(bookmark.id);
    });
    _snack('Removed from bookmarks');
  }

  Future<void> _deleteAll() async {
    if (_bookmarks.isEmpty) {
      _snack('No bookmarks to delete');
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete All Bookmarks?'),
        content: const Text(
          'This will permanently remove all saved bookmarks from this device.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete All'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await AppStore.instance.deleteBookmarks(
      _bookmarks.map((b) => b.id).toList(),
    );
    if (!mounted) return;
    setState(() {
      _selected.clear();
    });
    _snack('All bookmarks deleted');
  }

  Future<void> _moveSelected() async {
    final selected = _bookmarks.where((b) => _selected.contains(b.id)).toList();
    if (selected.isEmpty) return;
    final folder = await showDialog<String>(
      context: context,
      builder: (context) => MoveFolderDialog(initial: selected.first.folder),
    );
    if (folder == null) return;
    await AppStore.instance.moveBookmarks(selected.map((b) => b.id), folder);
    if (!mounted) return;
    setState(() {
      _selected.clear();
    });
    _snack('Bookmarks moved');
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
        onBookmarks: () {},
        onHistory: () => TabRouter.openPage(context, TabKind.history),
        onDownloads: () => TabRouter.openPage(context, TabKind.downloads),
        onSettings: () => TabRouter.openPage(context, TabKind.settings),
        onClearData: _deleteAll,
      ),
    );
  }

  Future<void> _addBookmark() async {
    final result = await showDialog<_BookmarkDraft>(
      context: context,
      builder: (context) => const AddBookmarkDialog(),
    );
    if (result == null) return;
    await AppStore.instance.addBookmark(
      Bookmark(
        id: 'bm-${DateTime.now().millisecondsSinceEpoch}',
        title: result.title,
        url: result.url,
        domain: _domain(result.url),
        folder: result.folder,
        savedAt: DateTime.now(),
        icon: 'auto_awesome',
      ),
    );
    if (!mounted) return;
    setState(() {});
    _snack('Bookmark added');
  }

  void _openBookmark(Bookmark bookmark) {
    if (!_isWebUrl(bookmark.url)) {
      _snack('This bookmark is not a web page');
      return;
    }
    TabRouter.openWeb(context, bookmark.url);
  }

  bool _isWebUrl(String url) {
    return url.startsWith('http://') || url.startsWith('https://');
  }

  String _domain(String url) {
    final clean = url.replaceFirst(RegExp(r'^https?://'), '');
    return clean.split('/').first;
  }

  @override
  Widget build(BuildContext context) {
    final visible = _visible;
    final counts = bookmarkCounts(_bookmarks);

    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            BrowserTopBar(
              address: 'browser://bookmarks',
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
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text(
                              'Bookmarks',
                              maxLines: 1,
                              style: BTypography.headline(),
                            ),
                          ),
                        ),
                        const SizedBox(width: BSpace.sm),
                        MediaQuery.withClampedTextScaling(
                          maxScaleFactor: 1.1,
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              TextButton.icon(
                                onPressed: _deleteAll,
                                icon: const Icon(Icons.delete_sweep, size: 18),
                                label: const Text('Delete All'),
                              ),
                              const SizedBox(width: BSpace.xs),
                              FilledButton.tonalIcon(
                                onPressed: _addBookmark,
                                icon: const Icon(Icons.add, size: 18),
                                label: const Text('Add'),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: BSpace.sm),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _search,
                            onChanged: (_) => setState(() {}),
                            decoration: InputDecoration(
                              hintText: 'Search bookmarks...',
                              prefixIcon: const Icon(Icons.search, size: 20),
                              isDense: true,
                              contentPadding: const EdgeInsets.symmetric(
                                vertical: 10,
                              ),
                            ),
                          ),
                        ),
                        IconButton(
                          onPressed: () => _snack('Import bookmarks'),
                          icon: const Icon(Icons.upload),
                          color: BColors.onSurfaceVariant,
                        ),
                        IconButton(
                          onPressed: () => _snack('Export bookmarks'),
                          icon: const Icon(Icons.download),
                          color: BColors.onSurfaceVariant,
                        ),
                      ],
                    ),
                    const SizedBox(height: BSpace.sm),
                    SizedBox(
                      height: 36,
                      child: ListView(
                        scrollDirection: Axis.horizontal,
                        children: [
                          for (final folder in kBookmarkFolders)
                            Padding(
                              padding: const EdgeInsets.only(right: BSpace.xs),
                              child: _FolderChip(
                                label: folder == 'Other Bookmarks'
                                    ? 'Other'
                                    : folder,
                                count: counts[folder] ?? 0,
                                selected: _folder == folder,
                                onTap: () => setState(() => _folder = folder),
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: BSpace.sm),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            _folder == 'All' ? 'All Bookmarks' : _folder,
                            style: BTypography.title(),
                          ),
                        ),
                        Text(
                          '${visible.length} ${visible.length == 1 ? 'item' : 'items'}',
                          style: BTypography.bodySmallMuted(),
                        ),
                        const SizedBox(width: BSpace.sm),
                        Container(
                          padding: const EdgeInsets.all(2),
                          decoration: BoxDecoration(
                            color: BColors.surfaceContainerLow,
                            border: Border.all(color: BColors.outlineSubtle),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Row(
                            children: [
                              _ViewButton(
                                icon: Icons.grid_view,
                                selected: _grid,
                                onTap: () => setState(() => _grid = true),
                              ),
                              _ViewButton(
                                icon: Icons.view_list,
                                selected: !_grid,
                                onTap: () => setState(() => _grid = false),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: BSpace.md),
                    if (_selected.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(bottom: BSpace.sm),
                        child: BulkActionBar(
                          count: _selected.length,
                          onMove: _moveSelected,
                          onDelete: _deleteSelected,
                          onClose: () => setState(() => _selected.clear()),
                        ),
                      ),
                    if (visible.isEmpty)
                      EmptyState(
                        icon: Icons.bookmarks,
                        title: 'No bookmarks here yet',
                        message:
                        'Save pages to this folder or adjust your search.',
                        action: FilledButton.icon(
                          onPressed: _addBookmark,
                          icon: const Icon(Icons.add),
                          label: const Text('Add Bookmark'),
                        ),
                      )
                    else if (_grid)
                      GridView.count(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        crossAxisCount: 2,
                        mainAxisSpacing: BSpace.sm,
                        crossAxisSpacing: BSpace.sm,
                        childAspectRatio:
                        0.92 / MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 2.0),
                        children: [
                          for (final bookmark in visible)
                            _BookmarkCard(
                              bookmark: bookmark,
                              selected: _selected.contains(bookmark.id),
                              onTap: () => _selected.isNotEmpty
                                  ? _toggleSelect(bookmark)
                                  : _openBookmark(bookmark),
                              onLongPress: () => _toggleSelect(bookmark),
                              onRemove: () => _removeOne(bookmark),
                            ),
                        ],
                      )
                    else
                      Column(
                        children: [
                          for (final bookmark in visible)
                            _ListBookmarkRow(
                              bookmark: bookmark,
                              selected: _selected.contains(bookmark.id),
                              onTap: () => _selected.isNotEmpty
                                  ? _toggleSelect(bookmark)
                                  : _openBookmark(bookmark),
                              onLongPress: () => _toggleSelect(bookmark),
                              onRemove: () => _removeOne(bookmark),
                            ),
                        ],
                      ),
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

class _FolderChip extends StatelessWidget {
  const _FolderChip({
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

class _ViewButton extends StatelessWidget {
  const _ViewButton({
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      visualDensity: VisualDensity.compact,
      iconSize: 20,
      onPressed: onTap,
      color: selected ? BColors.onSurface : BColors.onSurfaceVariant,
      icon: Icon(icon),
    );
  }
}

/// Three-dot dropdown used by both the grid card and the list row.
class _BookmarkMenu extends StatelessWidget {
  const _BookmarkMenu({required this.onRemove});

  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      tooltip: 'More options',
      padding: EdgeInsets.zero,
      iconSize: 18,
      color: BColors.surfaceContainer,
      icon: Icon(Icons.more_vert, size: 18, color: BColors.onSurfaceVariant),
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
              Text('Remove from bookmarks', style: BTypography.bodySmall()),
            ],
          ),
        ),
      ],
    );
  }
}

class _BookmarkCard extends StatelessWidget {
  const _BookmarkCard({
    required this.bookmark,
    required this.selected,
    required this.onTap,
    required this.onRemove,
    this.onLongPress,
  });

  final Bookmark bookmark;
  final bool selected;
  final VoidCallback onTap;
  final VoidCallback onRemove;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final color = bookmarkColor(bookmark.domain);
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      borderRadius: BRadius.md,
      child: Container(
        constraints: const BoxConstraints(minHeight: 120),
        padding: const EdgeInsets.all(BSpace.md),
        decoration: BoxDecoration(
          color: selected
              ? BColors.accentPurpleSoft.withValues(alpha: 150)
              : BColors.surfaceContainerLow,
          border: Border.all(
            color: selected ? BColors.primary : BColors.outlineSubtle,
          ),
          borderRadius: BRadius.md,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                SiteIcon(
                  url: bookmark.url,
                  fallbackIcon: bookmarkIcon(bookmark.icon),
                  fallbackColor: color,
                  size: 36,
                  radius: 9,
                ),
                const Spacer(),
                if (selected)
                  Icon(
                    Icons.check_circle,
                    size: 18,
                    color: BColors.primary,
                  )
                else
                  SizedBox(
                    width: 32,
                    height: 32,
                    child: _BookmarkMenu(onRemove: onRemove),
                  ),
              ],
            ),
            const Spacer(),
            Text(
              bookmark.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: BTypography.bodySmall(),
            ),
            const SizedBox(height: 2),
            Text(
              bookmark.domain,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: BTypography.bodySmallMuted(),
            ),
            const SizedBox(height: BSpace.xs),
            Text(
              formatDate(bookmark.savedAt),
              style: BTypography.bodySmallMuted(color: BColors.neutral60),
            ),
          ],
        ),
      ),
    );
  }
}

class _ListBookmarkRow extends StatelessWidget {
  const _ListBookmarkRow({
    required this.bookmark,
    required this.selected,
    required this.onTap,
    required this.onRemove,
    this.onLongPress,
  });

  final Bookmark bookmark;
  final bool selected;
  final VoidCallback onTap;
  final VoidCallback onRemove;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final color = bookmarkColor(bookmark.domain);
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: BSpace.sm),
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: BColors.outlineSubtle)),
        ),
        child: Row(
          children: [
            SiteIcon(
              url: bookmark.url,
              fallbackIcon: bookmarkIcon(bookmark.icon),
              fallbackColor: color,
              size: 38,
              radius: 9,
            ),
            const SizedBox(width: BSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(bookmark.title, style: BTypography.bodySmall()),
                  Text(
                    '${bookmark.domain} · ${formatDate(bookmark.savedAt)}',
                    style: BTypography.bodySmallMuted(),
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
              _BookmarkMenu(onRemove: onRemove),
          ],
        ),
      ),
    );
  }
}

class MoveFolderDialog extends StatefulWidget {
  const MoveFolderDialog({super.key, required this.initial});

  final String initial;

  @override
  State<MoveFolderDialog> createState() => _MoveFolderDialogState();
}

class _MoveFolderDialogState extends State<MoveFolderDialog> {
  late String _folder = widget.initial;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Move to folder'),
      content: DropdownButtonFormField<String>(
        value: _folder,
        decoration: const InputDecoration(labelText: 'Folder'),
        items: kBookmarkFolders
            .where((folder) => folder != 'All')
            .map(
              (folder) => DropdownMenuItem(value: folder, child: Text(folder)),
        )
            .toList(),
        onChanged: (value) {
          if (value == null) return;
          setState(() => _folder = value);
        },
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_folder),
          child: const Text('Move'),
        ),
      ],
    );
  }
}

class _BookmarkDraft {
  const _BookmarkDraft(this.title, this.url, this.folder);
  final String title;
  final String url;
  final String folder;
}

class AddBookmarkDialog extends StatefulWidget {
  const AddBookmarkDialog({super.key});

  @override
  State<AddBookmarkDialog> createState() => _AddBookmarkDialogState();
}

class _AddBookmarkDialogState extends State<AddBookmarkDialog> {
  final _title = TextEditingController();
  final _url = TextEditingController();
  String _folder = 'Other Bookmarks';

  @override
  void dispose() {
    _title.dispose();
    _url.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Add Bookmark'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _title,
              decoration: const InputDecoration(labelText: 'Title'),
            ),
            const SizedBox(height: BSpace.sm),
            TextField(
              controller: _url,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(labelText: 'URL'),
            ),
            const SizedBox(height: BSpace.sm),
            DropdownButtonFormField<String>(
              value: _folder,
              decoration: const InputDecoration(labelText: 'Folder'),
              items: kBookmarkFolders
                  .where((f) => f != 'All')
                  .map((f) => DropdownMenuItem(value: f, child: Text(f)))
                  .toList(),
              onChanged: (value) {
                if (value != null) setState(() => _folder = value);
              },
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            final title = _title.text.trim();
            final url = _url.text.trim();
            if (title.isEmpty || url.isEmpty) return;
            Navigator.of(context).pop(_BookmarkDraft(title, url, _folder));
          },
          child: const Text('Save'),
        ),
      ],
    );
  }
}