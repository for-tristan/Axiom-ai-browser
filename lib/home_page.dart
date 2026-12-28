import 'package:flutter/material.dart';

import 'axiom_mascot.dart';

import 'ai_chat.dart';
import 'search_suggestions.dart';
import 'theme.dart';
import 'common.dart';
import 'main_menu_sheet.dart';
import 'tabs_manager.dart';
import 'data.dart';
import 'store.dart';
import 'site_icon.dart';

String _domainForUrl(String url) {
  final clean = url.replaceFirst(RegExp(r'^https?://'), '');
  return clean.split('/').first;
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  final TextEditingController _address = TextEditingController(
    text: 'browser://home',
  );

  void _openAddress([String? value]) {
    final input = (value ?? _address.text).trim();
    if (input.isEmpty) return;
    _openUrl(input);
  }

  void _openUrl(String input) {
    TabRouter.openWeb(context, input);
  }

  void _openHistoryPage() {
    TabRouter.openPage(context, TabKind.history);
  }

  void _toggleBookmark() {
    final url = _address.text.trim();
    if (!_isWebUrl(url)) {
      _snack('Enter a website to bookmark');
      return;
    }
    final existing = AppStore.instance.bookmarkByUrl(url);
    if (existing != null) {
      AppStore.instance.deleteBookmarks([existing.id]);
      _snack('Bookmark removed');
      return;
    }
    AppStore.instance.addBookmark(
      Bookmark(
        id: 'bm-${url.hashCode}',
        title: _fallbackTitle(url),
        url: url,
        domain: _domain(url),
        folder: 'Bookmarks Bar',
        savedAt: DateTime.now(),
        icon: 'auto_awesome',
      ),
    );
    _snack('Bookmark added');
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

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  void _showMenu() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: BColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => MainMenuSheet(
        onNewTab: () => TabRouter.goHome(Navigator.of(context)),
        onReload: () => setState(() {}),
        onPrivateTab: () => TabRouter.openWeb(context, 'browser://private'),
        onBookmarks: () => TabRouter.openPage(context, TabKind.bookmarks),
        onHistory: () => TabRouter.openPage(context, TabKind.history),
        onDownloads: () => TabRouter.openPage(context, TabKind.downloads),
        onSettings: () => TabRouter.openPage(context, TabKind.settings),
        onClearData: _clearData,
      ),
    );
  }

  Future<void> _clearData() async {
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
    if (confirmed != true) return;
    await AppStore.instance.clearAll();
    _snack('Browsing data cleared');
  }

  Future<void> _addShortcut() async {
    final result = await showDialog<_ShortcutDraft>(
      context: context,
      builder: (context) => const AddShortcutDialog(),
    );
    if (result == null) return;
    await AppStore.instance.addShortcut(
      Shortcut(
        id: 'sc-${DateTime.now().microsecondsSinceEpoch}',
        title: result.title,
        url: result.url,
        icon: 'link',
      ),
    );
    _snack('Shortcut added');
  }

  Future<void> _editShortcut(Shortcut shortcut) async {
    final result = await showDialog<_ShortcutDraft>(
      context: context,
      builder: (context) => AddShortcutDialog(
        initialTitle: shortcut.title,
        initialUrl: shortcut.url,
        dialogTitle: 'Edit Shortcut',
        confirmLabel: 'Save',
      ),
    );
    if (result == null) return;
    await AppStore.instance.updateShortcut(
      shortcut.id,
      title: result.title,
      url: result.url,
    );
    _snack('Shortcut updated');
  }

  Future<void> _deleteShortcut(Shortcut shortcut) async {
    await AppStore.instance.deleteShortcut(shortcut.id);
    _snack('Shortcut deleted');
  }

  void _showAi() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const AiChatPage()),
    );
  }

  @override
  void dispose() {
    _address.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            HomeTopBar(
              addressController: _address,
              onSearch: _openAddress,
              onBookmark: _toggleBookmark,
              bookmarked:
              _isWebUrl(_address.text.trim()) &&
                  AppStore.instance.bookmarkByUrl(_address.text.trim()) != null,
              onMenu: _showMenu,
              onAi: _showAi,
            ),
            Expanded(
              child: ListenableBuilder(
                listenable: AppStore.instance,
                builder: (context, _) {
                  return SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(
                      horizontal: BSpace.md,
                      vertical: BSpace.lg,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _Hero(),
                        const SizedBox(height: BSpace.xl),
                        _SearchBar(onSubmit: (value) => _openAddress(value)),
                        const SizedBox(height: BSpace.xl),
                        _QuickAccess(
                          onOpen: _openUrl,
                          onAdd: _addShortcut,
                          onEdit: _editShortcut,
                          onDelete: _deleteShortcut,
                        ),
                        const SizedBox(height: BSpace.xl),
                        _ContinueBrowsing(
                          onOpen: _openUrl,
                          onSeeAll: _openHistoryPage,
                        ),
                        const SizedBox(height: BSpace.xl),
                        const SizedBox(height: BSpace.xl + BSpace.sm),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: BrowserBottomBar(
        onBookmarks: () => TabRouter.openPage(context, TabKind.bookmarks),
        onMenu: _showMenu,
        onForward: () => TabRouter.forward(Navigator.of(context)),
        onRefresh: () {
          setState(() {});
          _snack('Reloaded');
        },
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero();

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final greeting = now.hour < 12
        ? 'Good morning.'
        : now.hour < 18
        ? 'Good afternoon.'
        : 'Good evening.';
    return Column(
      children: [
        Text(
          TimeOfDay.fromDateTime(now).format(context),
          style: BTypography.displayMobile(weight: FontWeight.w600)
              .copyWith(fontSize: 48, height: 1.1),
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Flexible(
              child: Text(
                greeting,
                style: BTypography.displayMobile(),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        const SizedBox(height: BSpace.xs),
        Text(
          'Fewer surfaces, sharper focus.',
          textAlign: TextAlign.center,
          style: BTypography.bodySmallMuted(),
        ),
      ],
    );
  }
}

class _SearchBar extends StatefulWidget {
  const _SearchBar({required this.onSubmit});

  final ValueChanged<String> onSubmit;

  @override
  State<_SearchBar> createState() => _SearchBarState();
}

class _SearchBarState extends State<_SearchBar> {
  final TextEditingController _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(1),
      decoration: BoxDecoration(
        borderRadius: BRadius.lg,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [BColors.outlineSubtle, BColors.outlineSubtle],
        ),
      ),
      child: Container(
        height: 56,
        padding: const EdgeInsets.symmetric(horizontal: BSpace.md),
        decoration: BoxDecoration(
          color: BColors.surfaceContainer,
          borderRadius: const BorderRadius.all(Radius.circular(15)),
        ),
        child: Row(
          children: [
            const AxiomMascot(size: 26, animate: false),
            const SizedBox(width: BSpace.sm),
            Expanded(
              child: LiveSearch(
                controller: _controller,
                onSelected: (value) => widget.onSubmit(value),
                builder: (focusNode) => TextField(
                  focusNode: focusNode,
                  textInputAction: TextInputAction.go,
                  onSubmitted: (value) => widget.onSubmit(value),
                  controller: _controller,
                  style: BTypography.body(),
                  decoration: const InputDecoration(
                    isDense: true,
                    filled: false,
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    contentPadding: EdgeInsets.zero,
                    hintText: 'Ask AI or search anything...',
                  ),
                ),
              ),
            ),
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: BColors.primary,
                shape: BoxShape.circle,
              ),
              child: IconButton(
                onPressed: () => widget.onSubmit(_controller.text),
                icon: Icon(
                  Icons.arrow_upward,
                  size: 20,
                  color: BColors.onPrimary,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickAccess extends StatelessWidget {
  const _QuickAccess({
    required this.onOpen,
    required this.onAdd,
    required this.onEdit,
    required this.onDelete,
  });

  final ValueChanged<String> onOpen;
  final VoidCallback onAdd;
  final ValueChanged<Shortcut> onEdit;
  final ValueChanged<Shortcut> onDelete;

  Future<void> _showShortcutMenu(
      BuildContext tileContext,
      Shortcut shortcut,
      ) async {
    final box = tileContext.findRenderObject() as RenderBox;
    final overlay =
    Overlay.of(tileContext).context.findRenderObject() as RenderBox;
    final topLeft = box.localToGlobal(Offset.zero, ancestor: overlay);
    final position = RelativeRect.fromRect(
      topLeft & box.size,
      Offset.zero & overlay.size,
    );

    final choice = await showMenu<String>(
      context: tileContext,
      position: position,
      color: BColors.surfaceContainer,
      items: [
        PopupMenuItem<String>(
          value: 'edit',
          child: Row(
            children: [
              Icon(Icons.edit, size: 18, color: BColors.onSurfaceVariant),
              const SizedBox(width: BSpace.sm),
              Text('Edit', style: BTypography.bodySmall()),
            ],
          ),
        ),
        PopupMenuItem<String>(
          value: 'delete',
          child: Row(
            children: [
              Icon(
                Icons.delete_outline,
                size: 18,
                color: BColors.onSurfaceVariant,
              ),
              const SizedBox(width: BSpace.sm),
              Text('Delete', style: BTypography.bodySmall()),
            ],
          ),
        ),
      ],
    );

    if (choice == 'edit') {
      onEdit(shortcut);
    } else if (choice == 'delete') {
      onDelete(shortcut);
    }
  }

  @override
  Widget build(BuildContext context) {
    final shortcuts = AppStore.instance.shortcuts;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Quick Access',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.sm),
        GridView.count(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisCount: 4,
          mainAxisSpacing: BSpace.sm,
          crossAxisSpacing: BSpace.sm,
          childAspectRatio:
          0.92 / MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 2.0),
          children: [
            for (final shortcut in shortcuts)
              _QuickTile(
                icon: _iconForShortcut(shortcut.icon),
                label: shortcut.title,
                url: shortcut.url,
                color: _colorForShortcut(shortcut.url),
                backgroundColor: BColors.surfaceContainer,
                onTap: () => onOpen(shortcut.url),
                onLongPress: (tileContext) =>
                    _showShortcutMenu(tileContext, shortcut),
              ),
            _QuickTile(
              icon: Icons.add,
              label: 'Add',
              color: BColors.onSurfaceVariant,
              backgroundColor: BColors.surfaceContainerLow,
              dashed: true,
              onTap: onAdd,
            ),
          ],
        ),
      ],
    );
  }

  IconData _iconForShortcut(String icon) {
    return switch (icon) {
      'play' => Icons.play_circle_fill,
      'mail' => Icons.mail,
      'reddit' => Icons.people_alt,
      'code' => Icons.code,
      _ => Icons.link,
    };
  }

  Color _colorForShortcut(String url) {
    final lower = url.toLowerCase();
    if (lower.contains('github')) return BColors.onSurface;
    if (lower.contains('youtube')) return const Color(0xFFFF3B30);
    if (lower.contains('gmail') || lower.contains('mail.google')) {
      return const Color(0xFFEA4335);
    }
    if (lower.contains('reddit')) return const Color(0xFFFF4B00);
    return BColors.primary;
  }
}

class _QuickTile extends StatelessWidget {
  const _QuickTile({
    required this.icon,
    required this.label,
    required this.color,
    required this.backgroundColor,
    this.url,
    this.dashed = false,
    this.onTap,
    this.onLongPress,
  });

  final IconData icon;
  final String label;
  final Color color;
  final Color backgroundColor;
  final String? url;
  final bool dashed;
  final VoidCallback? onTap;
  final void Function(BuildContext context)? onLongPress;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress == null ? null : () => onLongPress!(context),
      borderRadius: BRadius.md,
      child: Container(
        decoration: BoxDecoration(
          color: dashed ? null : backgroundColor,
          border: dashed ? Border.all(color: BColors.outlineSubtle) : null,
          borderRadius: BRadius.md,
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (dashed || url == null)
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: dashed ? null : BColors.surface,
                  border: dashed
                      ? null
                      : Border.all(color: BColors.outlineSubtle),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 18, color: color),
              )
            else
              SiteIcon(
                url: url!,
                fallbackIcon: icon,
                fallbackColor: color,
                size: 32,
              ),
            const SizedBox(height: BSpace.sm),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: BTypography.labelSmall(color: BColors.onSurface),
            ),
          ],
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, required this.onSeeAll});

  final String title;
  final VoidCallback onSeeAll;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Text(
          title,
          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
        ),
        const Spacer(),
        InkWell(
          onTap: onSeeAll,
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.all(BSpace.xs),
            child: Icon(
              Icons.arrow_forward,
              size: 18,
              color: BColors.onSurfaceVariant,
            ),
          ),
        ),
      ],
    );
  }
}

class _ContinueBrowsing extends StatelessWidget {
  const _ContinueBrowsing({required this.onOpen, required this.onSeeAll});

  final ValueChanged<String> onOpen;
  final VoidCallback onSeeAll;

  @override
  Widget build(BuildContext context) {
    final recent = aggregateHistory(AppStore.instance.history).take(3);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _SectionHeader(title: 'Continue Browsing', onSeeAll: onSeeAll),
        const SizedBox(height: BSpace.sm),
        if (recent.isEmpty)
          Container(
            padding: const EdgeInsets.all(BSpace.md),
            decoration: BoxDecoration(
              color: BColors.surfaceContainerLow,
              border: Border.all(color: BColors.outlineSubtle),
              borderRadius: BRadius.md,
            ),
            child: Text(
              'No pages visited yet. Open a site to continue browsing here.',
              style: BTypography.bodySmallMuted(),
            ),
          )
        else
          for (final entry in recent)
            _BrowseRowCard(
              _BrowseCard(
                entry.title,
                _domainForUrl(entry.url),
                historyIcon(entry.icon),
                bookmarkColor(_domainForUrl(entry.url)),
                entry.url,
              ),
              onTap: () => onOpen(entry.url),
            ),
      ],
    );
  }
}

class _BrowseCard {
  _BrowseCard(this.title, this.domain, this.icon, this.color, this.url);
  final String title;
  final String domain;
  final IconData icon;
  final Color color;
  final String url;
}

class _BrowseRowCard extends StatelessWidget {
  const _BrowseRowCard(this.card, {this.onTap});

  final _BrowseCard card;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BRadius.md,
      child: Container(
        margin: const EdgeInsets.only(bottom: BSpace.sm),
        padding: const EdgeInsets.all(BSpace.md),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [BColors.surfaceContainer, BColors.surfaceContainer],
          ),
          border: Border.all(color: BColors.outlineSubtle),
          borderRadius: BRadius.md,
        ),
        child: Row(
          children: [
            SiteIcon(
              url: card.url,
              fallbackIcon: card.icon,
              fallbackColor: card.color,
              size: 40,
            ),
            const SizedBox(width: BSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    card.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: BTypography.bodySmall(),
                  ),
                  const SizedBox(height: 2),
                  Text(card.domain, style: BTypography.bodySmallMuted()),
                ],
              ),
            ),
            Icon(
              Icons.arrow_outward,
              size: 18,
              color: BColors.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}

class _ShortcutDraft {
  const _ShortcutDraft(this.title, this.url);
  final String title;
  final String url;
}

class AddShortcutDialog extends StatefulWidget {
  const AddShortcutDialog({
    super.key,
    this.initialTitle = '',
    this.initialUrl = '',
    this.dialogTitle = 'Add Shortcut',
    this.confirmLabel = 'Add',
  });

  final String initialTitle;
  final String initialUrl;
  final String dialogTitle;
  final String confirmLabel;

  @override
  State<AddShortcutDialog> createState() => _AddShortcutDialogState();
}

class _AddShortcutDialogState extends State<AddShortcutDialog> {
  late final TextEditingController _title = TextEditingController(
    text: widget.initialTitle,
  );
  late final TextEditingController _url = TextEditingController(
    text: widget.initialUrl,
  );

  @override
  void dispose() {
    _title.dispose();
    _url.dispose();
    super.dispose();
  }

  void _submit() {
    final title = _title.text.trim();
    final url = _url.text.trim();
    if (title.isEmpty || url.isEmpty) return;
    Navigator.of(context).pop(_ShortcutDraft(title, url));
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.dialogTitle),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _title,
              decoration: const InputDecoration(labelText: 'Name'),
            ),
            const SizedBox(height: BSpace.sm),
            TextField(
              controller: _url,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(labelText: 'URL'),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(onPressed: _submit, child: Text(widget.confirmLabel)),
      ],
    );
  }
}