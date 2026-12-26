import 'dart:convert';

import 'package:flutter/material.dart';

import 'axiom_mascot.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'ai_chat.dart';
import 'data.dart';
import 'site_icon.dart';
import 'store.dart';
import 'tabs_manager.dart';
import 'theme.dart';

// The page works on local data for now, so it needs no server.
// Later, only _send has to change to talk to the backend again.
const _base = 'workspaces';
const _storeKey = 'axiom.workspaces.v1';

int _nowSeconds() => DateTime.now().millisecondsSinceEpoch ~/ 1000;

Map<String, dynamic> _item(String id, String title, String url, String about) =>
    {'id': id, 'kind': 'page', 'title': title, 'url': url, 'preview': about};

Map<String, dynamic> _space(
    String id,
    String name,
    String description,
    int secondsAgo,
    List<List<String>> tabs,
    ) => {
  'id': id,
  'name': name,
  'description': description,
  'updated_at': _nowSeconds() - secondsAgo,
  'items': [
    for (var i = 0; i < tabs.length; i++)
      _item('$id-$i', tabs[i][0], 'https://${tabs[i][1]}', tabs[i][0]),
  ],
};

/// Sample content, the same as the design.
List<Map<String, dynamic>> _seed() => [
  _space('work', 'Work', 'Q4 roadmap & sprint planning docs', 120, [
    ['Q4 Roadmap', 'docs.google.com'],
    ['Sprint Board', 'trello.com'],
    ['Team Chat', 'slack.com'],
    ['Pull Requests', 'github.com'],
    ['Calendar', 'calendar.google.com'],
    ['Mail', 'mail.google.com'],
  ]),
  _space('research', 'Research', 'LLM inference & browser agent papers', 0, [
    ['arXiv: Agentic Web', 'arxiv.org'],
    ['GitHub: Axiom Core', 'github.com'],
    ['Latency Benchmarks', 'benchmark.ai'],
    ['Prompt Caching', 'blog.axiom.ai'],
    ['Hugging Face Papers', 'huggingface.co/papers'],
    ['Semantic Scholar', 'semanticscholar.org'],
    ['Papers with Code', 'paperswithcode.com'],
    ['Google Scholar', 'scholar.google.com'],
  ]),
  _space('study', 'Study', 'Distributed systems lecture notes', 3600, [
    ['Lecture Notes', 'ocw.mit.edu'],
    ['Raft Consensus', 'raft.github.io'],
    ['Wikipedia: CAP', 'en.wikipedia.org/wiki/CAP_theorem'],
    ['YouTube Lectures', 'youtube.com'],
  ]),
  _space('personal', 'Personal', 'Flight booking & weekend itinerary', 86400, [
    ['Flights', 'google.com/travel/flights'],
    ['Hotels', 'booking.com'],
    ['Maps', 'maps.google.com'],
  ]),
];

Future<dynamic> _send(String method, String url, [Object? body]) async {
  final prefs = await SharedPreferences.getInstance();
  final saved = prefs.getString(_storeKey);
  final all = saved == null
      ? _seed()
      : (jsonDecode(saved) as List).cast<Map<String, dynamic>>();
  Map<String, dynamic> summary(Map<String, dynamic> w) => {
    ...w,
    'source_count': (w['items'] as List).length,
  };
  final parts = url.split('/');
  final data = (body ?? <String, dynamic>{}) as Map;
  final newId = '${DateTime.now().microsecondsSinceEpoch}';
  dynamic result;

  if (parts.length == 1) {
    if (method == 'POST') {
      all.add({
        'id': newId,
        ...data,
        'updated_at': _nowSeconds(),
        'items': <dynamic>[],
      });
    }
    result = all.map(summary).toList();
  } else {
    final w = all.firstWhere((w) => w['id'] == parts[1]);
    if (parts.length == 4) {
      // Edit or delete one tab.
      final items = w['items'] as List;
      final item = items.firstWhere((i) => i['id'] == parts[3]) as Map;
      if (method == 'DELETE') {
        items.remove(item);
      } else {
        item.addAll(data);
      }
      w['updated_at'] = _nowSeconds();
    } else if (parts.length == 3) {
      final address = '${data['url']}';
      (w['items'] as List).add(
        _item(newId, Uri.tryParse(address)?.host ?? address, address, ''),
      );
      w['updated_at'] = _nowSeconds();
    } else if (method == 'PATCH') {
      w.addAll(data.cast<String, dynamic>());
      w['updated_at'] = _nowSeconds();
    } else if (method == 'DELETE') {
      all.remove(w);
    }
    result = summary(w);
  }
  await prefs.setString(_storeKey, jsonEncode(all));
  return result;
}

Future<List<Map<String, dynamic>>> _loadAll() async {
  final data = await _send('GET', _base);
  return (data as List).cast<Map<String, dynamic>>();
}

void _snack(BuildContext context, String message) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
  );
}

const _dots = [
  Color(0xFF3B9BFF),
  Color(0xFF8B7CFF),
  Color(0xFF2EC4B6),
  Color(0xFFF5B942),
];

IconData _iconFor(String name) {
  final n = name.toLowerCase();
  if (n.contains('work')) return Icons.work_outline;
  if (n.contains('research')) return Icons.auto_awesome_outlined;
  if (n.contains('study')) return Icons.menu_book_outlined;
  return Icons.explore_outlined;
}

String _ago(dynamic seconds) {
  if (seconds is! num) return 'recently';
  final d = DateTime.now().difference(
    DateTime.fromMillisecondsSinceEpoch(seconds.toInt() * 1000),
  );
  if (d.inMinutes < 1) return 'just now';
  if (d.inHours < 1) return '${d.inMinutes}m ago';
  if (d.inDays < 1) return '${d.inHours}h ago';
  if (d.inDays == 1) return 'yesterday';
  return '${d.inDays}d ago';
}

/// The last workspace the user opened ("Active now").
String? _activeId = 'research';

/// Top bar shown while selecting workspaces or tabs.
class _SelectionBar extends StatelessWidget {
  const _SelectionBar({
    required this.count,
    required this.onCancel,
    required this.onSelectAll,
    required this.onDelete,
  });

  final int count;
  final VoidCallback onCancel;
  final VoidCallback onSelectAll;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(BSpace.sm),
      child: Row(
        children: [
          IconButton(
            tooltip: 'Cancel',
            onPressed: onCancel,
            icon: const Icon(Icons.close),
          ),
          Expanded(
            child: Text('$count selected', style: BTypography.title()),
          ),
          TextButton(onPressed: onSelectAll, child: const Text('Select all')),
          IconButton(
            tooltip: 'Delete',
            onPressed: onDelete,
            icon: const Icon(Icons.delete_outline),
          ),
        ],
      ),
    );
  }
}

Future<bool> _confirmDelete(BuildContext context, String what) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text('Delete $what?'),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialog, false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialog, true),
          child: const Text('Delete'),
        ),
      ],
    ),
  );
  return ok == true;
}

/// Screen 1: the list of workspaces.
class WorkspacePage extends StatefulWidget {
  const WorkspacePage({super.key});

  @override
  State<WorkspacePage> createState() => _WorkspacePageState();
}

class _WorkspacePageState extends State<WorkspacePage> {
  late Future<List<Map<String, dynamic>>> _list = _loadAll();
  final Set<String> _selected = {};

  void _toggle(String id) {
    setState(() {
      if (!_selected.remove(id)) _selected.add(id);
    });
  }

  Future<void> _selectAll() async {
    final all = await _list;
    if (!mounted) return;
    setState(() => _selected.addAll(all.map((w) => '${w['id']}')));
  }

  Future<void> _deleteSelected() async {
    final ids = _selected.toList();
    if (!await _confirmDelete(context, '${ids.length} workspaces')) return;
    for (final id in ids) {
      await _send('DELETE', '$_base/$id');
    }
    if (!mounted) return;
    _selected.clear();
    await _reload();
  }

  Future<void> _reload() async {
    if (!mounted) return;
    setState(() {
      _list = _loadAll();
    });
    try {
      await _list;
    } catch (_) {
      // The FutureBuilder shows the error.
    }
  }

  Future<void> _change(String method, String url, [Object? body]) async {
    try {
      await _send(method, url, body);
      await _reload();
    } catch (e) {
      if (mounted) _snack(context, '$e');
    }
  }

  Future<void> _addOrEdit([Map<String, dynamic>? w]) async {
    var name = '${w?['name'] ?? ''}';
    var description = '${w?['description'] ?? ''}';
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(w == null ? 'New workspace' : 'Edit workspace'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                initialValue: name,
                autofocus: true,
                onChanged: (v) => name = v,
                decoration: const InputDecoration(labelText: 'Name'),
              ),
              TextFormField(
                initialValue: description,
                maxLines: 3,
                onChanged: (v) => description = v,
                decoration: const InputDecoration(labelText: 'Description'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (ok != true || name.trim().isEmpty) return;
    final body = {'name': name.trim(), 'description': description.trim()};
    if (w == null) {
      await _change('POST', _base, body);
    } else {
      await _change('PATCH', '$_base/${w['id']}', body);
    }
  }

  Future<void> _options(Map<String, dynamic> w) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: BColors.surfaceContainerLow,
      builder: (sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.check_circle_outline),
              title: const Text('Select'),
              onTap: () => Navigator.pop(sheet, 'select'),
            ),
            ListTile(
              leading: const Icon(Icons.edit_outlined),
              title: const Text('Edit'),
              onTap: () => Navigator.pop(sheet, 'edit'),
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline),
              title: const Text('Delete workspace and its tabs'),
              onTap: () => Navigator.pop(sheet, 'delete'),
            ),
          ],
        ),
      ),
    );
    if (choice == 'select') _toggle('${w['id']}');
    if (choice == 'edit') await _addOrEdit(w);
    if (choice == 'delete') await _change('DELETE', '$_base/${w['id']}');
  }

  Future<void> _open(List<Map<String, dynamic>> all, String id) async {
    _activeId = id;
    await Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => _WorkspaceTabs(all: all, id: id),
      ),
    );
    await _reload();
  }

  Widget _card(List<Map<String, dynamic>> all, int i) {
    final w = all[i];
    final id = '${w['id']}';
    final active = id == _activeId;
    final muted = BTypography.bodySmallMuted();
    const grey = BColors.onSurfaceVariant;
    return Padding(
      padding: const EdgeInsets.only(bottom: BSpace.md),
      child: Material(
        color: BColors.surfaceContainerLow,
        shape: RoundedRectangleBorder(
          borderRadius: BRadius.lg,
          side: BorderSide(
            color: _selected.contains(id)
                ? BColors.primary
                : BColors.outlineSubtle,
            width: _selected.contains(id) ? 2 : 1,
          ),
        ),
        child: InkWell(
          borderRadius: BRadius.lg,
          onTap: () => _selected.isEmpty ? _open(all, id) : _toggle(id),
          onLongPress: () => _selected.isEmpty ? _options(w) : _toggle(id),
          child: Padding(
            padding: const EdgeInsets.all(BSpace.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(_iconFor('${w['name']}'), size: 20),
                    const SizedBox(width: BSpace.sm),
                    Expanded(
                      child: Text('${w['name']}', style: BTypography.title()),
                    ),
                    CircleAvatar(
                      radius: 5,
                      backgroundColor: _dots[i % _dots.length],
                    ),
                  ],
                ),
                const SizedBox(height: BSpace.sm),
                Row(
                  children: [
                    const Icon(Icons.tab_outlined, size: 14, color: grey),
                    const SizedBox(width: BSpace.xs),
                    Text('${w['source_count'] ?? 0} tabs', style: muted),
                    const SizedBox(width: BSpace.md),
                    if (active)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: BColors.accentPurpleSoft,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          'Active now',
                          style: BTypography.labelSmall(
                            color: BColors.primary90,
                          ),
                        ),
                      )
                    else ...[
                      const Icon(Icons.sync, size: 14, color: grey),
                      const SizedBox(width: BSpace.xs),
                      Flexible(
                        child: Text(
                          'Synced ${_ago(w['updated_at'])}',
                          overflow: TextOverflow.ellipsis,
                          style: muted,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: BSpace.sm),
                Text(
                  '${w['description'] ?? ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: muted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      floatingActionButton: FloatingActionButton(
        tooltip: 'Ask Axiom',
        shape: const CircleBorder(),
        backgroundColor: BColors.primary,
        foregroundColor: BColors.onPrimary,
        onPressed: () async {
          try {
            final all = await _list;
            if (!context.mounted) return;
            if (all.isEmpty) {
              _snack(context, 'Create a workspace first');
              return;
            }
            final known = all.any((w) => '${w['id']}' == _activeId);
            _showAsk(context, all, known ? _activeId! : '${all.first['id']}');
          } catch (e) {
            if (context.mounted) _snack(context, '$e');
          }
        },
        child: const AxiomMascot(size: 26, animate: false),
      ),
      body: SafeArea(
        child: Column(
          children: [
            if (_selected.isNotEmpty)
              _SelectionBar(
                count: _selected.length,
                onCancel: () => setState(_selected.clear),
                onSelectAll: _selectAll,
                onDelete: _deleteSelected,
              )
            else
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 20, 16, 16),
                child: Row(
                  children: [
                    IconButton(
                      tooltip: 'Back',
                      onPressed: () => Navigator.of(context).maybePop(),
                      icon: const Icon(Icons.arrow_back),
                    ),
                    const SizedBox(width: BSpace.xs),
                    Expanded(
                      child: Text(
                        'Workspaces',
                        style: BTypography.displayMobile(),
                      ),
                    ),
                    IconButton.filled(
                      tooltip: 'New workspace',
                      style: IconButton.styleFrom(
                        backgroundColor: BColors.surfaceContainer,
                        foregroundColor: BColors.onSurface,
                      ),
                      onPressed: () => _addOrEdit(),
                      icon: const Icon(Icons.add),
                    ),
                  ],
                ),
              ),
            Expanded(
              child: FutureBuilder<List<Map<String, dynamic>>>(
                future: _list,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  final all = snapshot.data ?? [];
                  return RefreshIndicator(
                    onRefresh: _reload,
                    child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
                      children: [
                        if (snapshot.hasError)
                          Text(
                            'Could not load workspaces. Pull to retry.\n'
                                '${snapshot.error}',
                          )
                        else if (all.isEmpty)
                          const Text('No workspaces yet. Tap + to add one.'),
                        for (var i = 0; i < all.length; i++) _card(all, i),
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

/// Screen 2: the tabs of one workspace.
class _WorkspaceTabs extends StatefulWidget {
  const _WorkspaceTabs({required this.all, required this.id});

  final List<Map<String, dynamic>> all;
  final String id;

  @override
  State<_WorkspaceTabs> createState() => _WorkspaceTabsState();
}

class _WorkspaceTabsState extends State<_WorkspaceTabs> {
  late String _id = widget.id;
  late Future<dynamic> _detail = _send('GET', '$_base/$_id');
  final _address = TextEditingController();
  final Set<String> _selected = {};

  void _toggle(String id) {
    setState(() {
      if (!_selected.remove(id)) _selected.add(id);
    });
  }

  Future<void> _selectAll() async {
    final data = await _send('GET', '$_base/$_id');
    if (!mounted) return;
    final items = data['items'] as List;
    setState(() => _selected.addAll(items.map((i) => '${i['id']}')));
  }

  Future<void> _deleteSelected() async {
    final ids = _selected.toList();
    if (!await _confirmDelete(context, '${ids.length} tabs')) return;
    for (final id in ids) {
      await _send('DELETE', '$_base/$_id/items/$id');
    }
    if (!mounted) return;
    _selected.clear();
    _load();
  }

  @override
  void dispose() {
    _address.dispose();
    super.dispose();
  }

  void _load() {
    if (!mounted) return;
    setState(() {
      _detail = _send('GET', '$_base/$_id');
    });
  }

  /// Opens the typed address and saves it as a tab of this workspace.
  Future<void> _submit(String input) async {
    final value = input.trim();
    if (value.isEmpty) return;
    final isUrl = value.startsWith('http://') || value.startsWith('https://');
    final url = isUrl
        ? value
        : value.contains('.') && !value.contains(' ')
        ? 'https://$value'
        : 'https://www.google.com/search?q=${Uri.encodeComponent(value)}';
    final id = _id;
    _address.clear();
    final saving = _send('POST', '$_base/$id/items', {
      'kind': 'page',
      'url': url,
    }).then<Object?>((_) => null, onError: (Object e) => e);
    await TabRouter.openWeb(context, url);
    final error = await saving;
    if (!mounted) return;
    if (error != null) _snack(context, 'Tab was not saved: $error');
    _load();
  }

  Widget _switcher() {
    return Container(
      margin: const EdgeInsets.all(BSpace.lg),
      padding: const EdgeInsets.all(BSpace.xs),
      decoration: BoxDecoration(
        color: BColors.surfaceContainer,
        borderRadius: BRadius.full,
      ),
      child: LayoutBuilder(
        builder: (context, box) {
          final count = widget.all.length.clamp(1, 3);
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final w in widget.all)
                  GestureDetector(
                    onTap: () {
                      _id = '${w['id']}';
                      _activeId = _id;
                      _selected.clear();
                      _load();
                    },
                    child: Container(
                      width: box.maxWidth / count,
                      height: 36,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: '${w['id']}' == _id ? BColors.primary : null,
                        borderRadius: BRadius.full,
                      ),
                      child: Text(
                        '${w['name']}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: BTypography.labelSmall(
                          color: '${w['id']}' == _id
                              ? BColors.onPrimary
                              : BColors.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }

  /// Long press on a tab: edit or delete it.
  Future<void> _tabOptions(Map<String, dynamic> item) async {
    final itemUrl = '$_base/$_id/items/${item['id']}';
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: BColors.surfaceContainerLow,
      builder: (sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.check_circle_outline),
              title: const Text('Select'),
              onTap: () => Navigator.pop(sheet, 'select'),
            ),
            ListTile(
              leading: const Icon(Icons.edit_outlined),
              title: const Text('Edit tab'),
              onTap: () => Navigator.pop(sheet, 'edit'),
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline),
              title: const Text('Delete tab'),
              onTap: () => Navigator.pop(sheet, 'delete'),
            ),
          ],
        ),
      ),
    );
    if (choice == null || !mounted) return;
    if (choice == 'select') {
      _toggle('${item['id']}');
      return;
    }
    if (choice == 'delete') {
      await _send('DELETE', itemUrl);
      _load();
      return;
    }
    var title = '${item['title']}';
    var address = '${item['url'] ?? ''}';
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Edit tab'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                initialValue: title,
                onChanged: (v) => title = v,
                decoration: const InputDecoration(labelText: 'Name'),
              ),
              TextFormField(
                initialValue: address,
                keyboardType: TextInputType.url,
                onChanged: (v) => address = v,
                decoration: const InputDecoration(labelText: 'URL'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (ok != true || title.trim().isEmpty || address.trim().isEmpty) return;
    var url = address.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://$url';
    }
    await _send('PATCH', itemUrl, {'title': title.trim(), 'url': url});
    _load();
  }

  Widget _tabCard(Map<String, dynamic> item) {
    final url = '${item['url'] ?? ''}';
    final note = item['kind'] == 'note';
    final icon = note ? Icons.sticky_note_2_outlined : Icons.public;
    return InkWell(
      borderRadius: BRadius.lg,
      onLongPress: () => _selected.isEmpty
          ? _tabOptions(item)
          : _toggle('${item['id']}'),
      onTap: () {
        if (_selected.isNotEmpty) {
          _toggle('${item['id']}');
          return;
        }
        if (url.isNotEmpty) {
          TabRouter.openWeb(context, url);
        } else {
          _snack(context, '${item['preview'] ?? ''}');
        }
      },
      child: Container(
        padding: const EdgeInsets.all(BSpace.sm),
        decoration: BoxDecoration(
          color: BColors.surfaceContainerLow,
          borderRadius: BRadius.lg,
          border: Border.all(
            color: _selected.contains('${item['id']}')
                ? BColors.primary
                : BColors.outlineSubtle,
            width: _selected.contains('${item['id']}') ? 2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: _Thumbnail(url: url)),
            const SizedBox(height: BSpace.sm),
            SiteIcon(
              url: url,
              fallbackIcon: icon,
              fallbackColor: BColors.primary,
              size: 20,
              radius: 5,
            ),
            const SizedBox(height: BSpace.xs),
            Text(
              '${item['title']}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: BTypography.labelSmall(color: BColors.onSurface),
            ),
            Text(
              url.isEmpty
                  ? 'Note'
                  : (Uri.tryParse(url)?.host ?? url).replaceFirst('www.', ''),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: BTypography.bodySmallMuted(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _bottomBar() {
    return Container(
      margin: const EdgeInsets.all(BSpace.md),
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: BColors.surfaceContainer,
        borderRadius: BRadius.full,
        border: Border.all(color: BColors.outlineSubtle),
      ),
      child: Row(
        children: [
          IconButton(
            tooltip: 'All workspaces',
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.grid_view_outlined),
          ),
          Expanded(
            child: TextField(
              controller: _address,
              textInputAction: TextInputAction.go,
              onSubmitted: _submit,
              style: BTypography.bodySmall(),
              decoration: InputDecoration(
                isDense: true,
                filled: true,
                fillColor: BColors.surfaceContainerHigh,
                prefixIcon: const Icon(Icons.search, size: 18),
                hintText: 'Search or enter URL',
                contentPadding: const EdgeInsets.symmetric(vertical: 10),
                border: OutlineInputBorder(
                  borderRadius: BRadius.full,
                  borderSide: BorderSide.none,
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BRadius.full,
                  borderSide: BorderSide.none,
                ),
              ),
            ),
          ),
          const SizedBox(width: BSpace.sm),
          IconButton.filled(
            tooltip: 'Ask Axiom',
            style: IconButton.styleFrom(
              backgroundColor: BColors.primary,
              foregroundColor: BColors.onPrimary,
            ),
            onPressed: () => _showAsk(context, widget.all, _id),
            icon: const AxiomMascot(size: 26, animate: false),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        child: Column(
          children: [
            if (_selected.isNotEmpty)
              _SelectionBar(
                count: _selected.length,
                onCancel: () => setState(_selected.clear),
                onSelectAll: _selectAll,
                onDelete: _deleteSelected,
              )
            else
              _switcher(),
            Expanded(
              child: FutureBuilder<dynamic>(
                future: _detail,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  if (snapshot.hasError) {
                    return Center(child: Text('${snapshot.error}'));
                  }
                  final data = snapshot.data as Map<String, dynamic>;
                  final items = (data['items'] as List? ?? [])
                      .cast<Map<String, dynamic>>();
                  final reports = data['reports'] as List? ?? [];
                  if (items.isEmpty && reports.isEmpty) {
                    return const Center(
                      child: Text('No tabs yet. Add one from the bar below.'),
                    );
                  }
                  return CustomScrollView(
                    slivers: [
                      SliverPadding(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        sliver: SliverGrid.count(
                          crossAxisCount: 2,
                          mainAxisSpacing: BSpace.md,
                          crossAxisSpacing: BSpace.md,
                          childAspectRatio: 0.9,
                          children: [for (final i in items) _tabCard(i)],
                        ),
                      ),
                      SliverList.list(
                        children: [
                          for (final r in reports)
                            ListTile(
                              leading: const Icon(Icons.description_outlined),
                              title: Text('${r['title'] ?? 'Report'}'),
                            ),
                        ],
                      ),
                    ],
                  );
                },
              ),
            ),
            _bottomBar(),
          ],
        ),
      ),
    );
  }
}

/// A small drawing of a web page, used as the tab preview.
class _Thumbnail extends StatelessWidget {
  const _Thumbnail({required this.url});

  final String url;

  Widget _box(double width, double height, [Color? color]) => Container(
    width: width,
    height: height,
    margin: const EdgeInsets.only(bottom: 4),
    decoration: BoxDecoration(
      color: color ?? BColors.surfaceContainerHigh,
      borderRadius: BorderRadius.circular(2),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final paper = url.contains('arxiv');
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: BColors.surface,
        borderRadius: BRadius.md,
        border: Border.all(color: BColors.outlineSubtle),
      ),
      clipBehavior: Clip.antiAlias,
      child: LayoutBuilder(
        builder: (context, box) {
          final w = box.maxWidth - 14;
          return SingleChildScrollView(
            physics: const NeverScrollableScrollPhysics(),
            child: Column(
              children: [
                Container(
                  height: 10,
                  color: paper
                      ? const Color(0xFFA32A2A)
                      : BColors.surfaceContainer,
                ),
                const SizedBox(height: 6),
                _box(w * 0.55, 6, BColors.neutral60),
                _box(w, 3),
                _box(w * 0.85, 3),
                const SizedBox(height: 3),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    for (var i = 0; i < 3; i++) _box(w * 0.3, 20),
                  ],
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final h in [8.0, 14.0, 11.0, 20.0, 16.0, 24.0])
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: _box(6, h, BColors.primary40),
                      ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Screen 3: the "Ask Axiom about this workspace" bottom sheet.
void _showAsk(
    BuildContext context,
    List<Map<String, dynamic>> all,
    String id,
    ) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: BColors.surfaceContainerLow,
    builder: (_) => _AskSheet(all: all, id: id),
  );
}

class _AskSheet extends StatefulWidget {
  const _AskSheet({required this.all, required this.id});

  final List<Map<String, dynamic>> all;
  final String id;

  @override
  State<_AskSheet> createState() => _AskSheetState();
}

class _AskSheetState extends State<_AskSheet> {
  late String _id = widget.id;
  final _input = TextEditingController();
  // Sample text from the design until a real answer arrives.
  late String _answer = widget.id == 'research'
      ? 'Synthesizing 8 open tabs: local context caching lowers browser '
      'agent latency by 42% across benchmarks.'
      : 'Ask a question about the tabs in this workspace.';
  bool _busy = false;

  String get _name =>
      '${widget.all.firstWhere((w) => '${w['id']}' == _id)['name']}';

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<List<Map<String, dynamic>>> _items() async {
    final data = await _send('GET', '$_base/$_id');
    return (data['items'] as List? ?? []).cast<Map<String, dynamic>>();
  }

  /// Closes the sheet and answers in the full-screen chat.
  Future<void> _ask(String question) async {
    if (question.trim().isEmpty || _busy) return;
    setState(() => _busy = true);
    try {
      final title = '$_name workspace';
      var text = [
        for (final i in await _items())
          '${i['title']}\n${i['url'] ?? ''}\n${i['preview'] ?? ''}',
      ].join('\n\n');
      if (text.length > 8000) text = text.substring(0, 8000);
      if (!mounted) return;
      final navigator = Navigator.of(context);
      navigator.pop();
      navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => AiChatPage(
            initialPrompt: question.trim(),
            pageContext: text,
            pageContextTitle: title,
            pageTitle: title,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _answer = '$e';
      });
    }
  }

  Future<void> _saveToReadingList() async {
    try {
      var saved = 0;
      for (final item in await _items()) {
        final url = '${item['url'] ?? ''}';
        if (url.isEmpty || AppStore.instance.bookmarkByUrl(url) != null) {
          continue;
        }
        await AppStore.instance.addBookmark(
          Bookmark(
            id: 'bm-${url.hashCode}',
            title: '${item['title']}',
            url: url,
            domain: Uri.tryParse(url)?.host ?? url,
            folder: 'Other Bookmarks',
            savedAt: DateTime.now(),
            icon: 'auto_awesome',
          ),
        );
        saved++;
      }
      if (mounted) {
        setState(() => _answer = 'Saved $saved new pages to Bookmarks.');
      }
    } catch (e) {
      if (mounted) setState(() => _answer = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        16,
        0,
        16,
        16 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const AxiomMascot(size: 26, animate: false),
                  const SizedBox(width: BSpace.md),
                  Expanded(
                    child: Text(
                      'Ask Axiom about\n$_name Workspace',
                      style: BTypography.title(),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: BSpace.md),
              Container(
                width: double.infinity,
                constraints: const BoxConstraints(maxHeight: 220),
                padding: const EdgeInsets.all(BSpace.md),
                decoration: BoxDecoration(
                  color: BColors.surfaceContainer,
                  borderRadius: BRadius.md,
                  border: Border.all(color: BColors.outlineSubtle),
                ),
                child: SingleChildScrollView(
                  child: SelectableText(
                    _answer,
                    style: BTypography.bodySmall(),
                  ),
                ),
              ),
              const SizedBox(height: BSpace.sm),
              Wrap(
                spacing: BSpace.sm,
                children: [
                  ActionChip(
                    label: const Text('Summarize all tabs'),
                    onPressed: () => _ask('Summarize all tabs'),
                  ),
                  ActionChip(
                    label: const Text('Save to Reading List'),
                    onPressed: _saveToReadingList,
                  ),
                ],
              ),
              const Divider(color: BColors.outlineSubtle),
              Wrap(
                spacing: BSpace.sm,
                children: [
                  for (final w in widget.all)
                    ChoiceChip(
                      label: Text('${w['name']}'),
                      selected: '${w['id']}' == _id,
                      showCheckmark: false,
                      selectedColor: BColors.primary,
                      labelStyle: BTypography.labelSmall(
                        color: '${w['id']}' == _id
                            ? BColors.onPrimary
                            : BColors.onSurface,
                      ),
                      onSelected: _busy
                          ? null
                          : (_) => setState(() {
                        _id = '${w['id']}';
                        _answer = 'Ask a question about these tabs.';
                      }),
                    ),
                ],
              ),
              const SizedBox(height: BSpace.sm),
              TextField(
                controller: _input,
                textInputAction: TextInputAction.send,
                onSubmitted: _ask,
                decoration: InputDecoration(
                  hintText: 'Ask a follow-up...',
                  suffixIcon: IconButton(
                    onPressed: () => _ask(_input.text),
                    icon: const Icon(Icons.send),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}