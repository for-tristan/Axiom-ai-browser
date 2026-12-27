import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import 'markdown_view.dart';
import 'report_builder.dart';
import 'site_icon.dart';
import 'tabs_manager.dart';
import 'theme.dart';

/// Files and searchable reports of one workspace.
class WorkspaceExtras extends StatefulWidget {
  const WorkspaceExtras({super.key, required this.data, required this.onSave});

  final Map<String, dynamic> data;
  final Future<void> Function(Map<String, dynamic> patch) onSave;

  @override
  State<WorkspaceExtras> createState() => _WorkspaceExtrasState();
}

class _WorkspaceExtrasState extends State<WorkspaceExtras> {
  String _query = '';
  final Set<Object?> _picked = {};

  void _togglePick(Object? id) => setState(() {
    if (!_picked.remove(id)) _picked.add(id);
  });

  List<Map<String, dynamic>> get _pickedTabs =>
      _listOf('items').where((t) => _picked.contains(t['id'])).toList();

  Future<void> _deletePicked() async {
    final rest = _listOf('items')
        .where((t) => !_picked.contains(t['id']))
        .toList();
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text('Delete ${_picked.length} tabs?'),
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
    if (ok != true || !mounted) return;
    setState(_picked.clear);
    await widget.onSave({'items': rest});
  }

  List<Map<String, dynamic>> _listOf(String key) =>
      (widget.data[key] as List? ?? []).cast<Map<String, dynamic>>();

  String _newId() => '${DateTime.now().microsecondsSinceEpoch}';

  Future<void> _addFiles() async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      final picked = await openFiles();
      if (picked.isEmpty) return;
      final dir = await getApplicationDocumentsDirectory();
      final files = [..._listOf('files')];
      for (final file in picked) {
        final id = _newId();
        final path = '${dir.path}/${id}_${file.name}';
        await file.saveTo(path);
        files.add({'id': id, 'name': file.name, 'path': path});
      }
      await widget.onSave({'files': files});
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Could not add file: $e')));
    }
  }

  Future<void> _createReport([List<Map<String, dynamic>>? tabs]) async {
    final report = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => ReportSheet(
        name: '${widget.data['name'] ?? 'Workspace'}',
        tabs: tabs ?? _listOf('items'),
        preselectAll: tabs != null,
      ),
    );
    if (report == null) return;
    await widget.onSave({
      'reports': [report, ..._listOf('reports')],
    });
    await _openFile('${report['path']}');
  }

  Future<void> _openFile(String path) async {
    final messenger = ScaffoldMessenger.of(context);
    final result = await OpenFilex.open(path);
    if (result.type != ResultType.done) {
      messenger.showSnackBar(
        SnackBar(content: Text('Cannot open file: ${result.message}')),
      );
    }
  }

  Future<void> _remove(String key, Object? id) => widget.onSave({
    key: _listOf(key).where((e) => e['id'] != id).toList(),
  });

  void _openReport(Map<String, dynamic> report) {
    final path = '${report['path'] ?? ''}';
    if (path.endsWith('.pdf') || path.endsWith('.doc')) {
      _openFile(path);
      return;
    }
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => SingleChildScrollView(
        padding: const EdgeInsets.all(BSpace.lg),
        child: MarkdownView('${report['content'] ?? ''}'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final query = _query.trim().toLowerCase();
    bool matches(Map<String, dynamic> r) =>
        '${r['title']} ${r['content']}'.toLowerCase().contains(query);
    final reports = _listOf('reports').where(matches).toList();

    // Tabs matching the search (selected ones stay visible).
    final tabs = _listOf('items').where((t) {
      if (_picked.contains(t['id'])) return true;
      return query.isNotEmpty &&
          '${t['title']} ${t['url']}'.toLowerCase().contains(query);
    }).toList();

    return Padding(
      padding: const EdgeInsets.all(BSpace.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text('Files', style: BTypography.title())),
              TextButton.icon(
                onPressed: _addFiles,
                icon: const Icon(Icons.attach_file, size: 18),
                label: const Text('Add files'),
              ),
            ],
          ),
          for (final f in _listOf('files'))
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.insert_drive_file_outlined),
              title: Text('${f['name']}', style: BTypography.bodySmall()),
              onTap: () => OpenFilex.open('${f['path']}'),
              trailing: IconButton(
                icon: const Icon(Icons.close, size: 18),
                onPressed: () => _remove('files', f['id']),
              ),
            ),
          const SizedBox(height: BSpace.md),
          Row(
            children: [
              Expanded(child: Text('Reports', style: BTypography.title())),
              TextButton.icon(
                onPressed: () => _createReport(),
                icon: const Icon(Icons.note_add_outlined, size: 18),
                label: const Text('Create report'),
              ),
            ],
          ),
          TextField(
            onChanged: (value) => setState(() => _query = value),
            style: BTypography.bodySmall(),
            decoration: const InputDecoration(
              isDense: true,
              prefixIcon: Icon(Icons.search, size: 18),
              hintText: 'Search reports',
            ),
          ),
          if (_picked.isNotEmpty)
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: BSpace.xs,
              children: [
                Text('${_picked.length} selected',
                    style: BTypography.bodySmall()),
                TextButton.icon(
                  onPressed: () => _createReport(_pickedTabs),
                  icon: const Icon(Icons.note_add_outlined, size: 18),
                  label: const Text('Report'),
                ),
                TextButton.icon(
                  onPressed: _deletePicked,
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: const Text('Delete'),
                ),
                TextButton(
                  onPressed: () => setState(_picked.clear),
                  child: const Text('Cancel'),
                ),
              ],
            ),
          for (final t in tabs)
            ListTile(
              contentPadding: EdgeInsets.zero,
              selected: _picked.contains(t['id']),
              leading: _picked.contains(t['id'])
                  ? const Icon(Icons.check_circle)
                  : SiteIcon(
                url: '${t['url'] ?? ''}',
                fallbackIcon: Icons.public,
                fallbackColor: BColors.primary,
                size: 24,
              ),
              title: Text('${t['title']}', style: BTypography.bodySmall()),
              subtitle: Text('${t['url'] ?? ''}',
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              onLongPress: () => _togglePick(t['id']),
              onTap: () {
                if (_picked.isNotEmpty) {
                  _togglePick(t['id']);
                } else if ('${t['url'] ?? ''}'.isNotEmpty) {
                  TabRouter.openWeb(context, '${t['url']}');
                }
              },
            ),
          if (reports.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: BSpace.md),
              child: Text('No reports found.', style: BTypography.bodySmallMuted()),
            ),
          for (final r in reports)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.description_outlined),
              title: Text('${r['title']}', style: BTypography.bodySmall()),
              onTap: () => _openReport(r),
              trailing: IconButton(
                icon: const Icon(Icons.close, size: 18),
                onPressed: () => _remove('reports', r['id']),
              ),
            ),
        ],
      ),
    );
  }
}