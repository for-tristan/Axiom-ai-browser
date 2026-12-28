import 'package:flutter/material.dart';

import 'store.dart';
import 'theme.dart';

typedef _Hit = ({String title, String url});

/// Filters history and bookmarks on every typed letter under a search field.
class LiveSearch extends StatefulWidget {
  const LiveSearch({
    super.key,
    required this.controller,
    required this.onSelected,
    required this.builder,
  });

  final TextEditingController controller;
  final ValueChanged<String> onSelected;
  final Widget Function(FocusNode focusNode) builder;

  @override
  State<LiveSearch> createState() => _LiveSearchState();
}

class _LiveSearchState extends State<LiveSearch> {
  final FocusNode _focus = FocusNode();

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  Iterable<_Hit> _matches(TextEditingValue value) {
    final q = value.text.trim().toLowerCase();
    if (q.isEmpty) return const [];
    final seen = <String>{};
    return [
      for (final b in AppStore.instance.bookmarks)
        (title: b.title, url: b.url),
      for (final h in AppStore.instance.history) (title: h.title, url: h.url),
    ]
        .where((e) =>
    '${e.title} ${e.url}'.toLowerCase().contains(q) && seen.add(e.url))
        .take(20);
  }

  @override
  Widget build(BuildContext context) {
    return RawAutocomplete<_Hit>(
      textEditingController: widget.controller,
      focusNode: _focus,
      displayStringForOption: (hit) => hit.url,
      optionsBuilder: _matches,
      onSelected: (hit) {
        _focus.unfocus();
        widget.onSelected(hit.url);
      },
      fieldViewBuilder: (_, _, focusNode, _) => widget.builder(focusNode),
      optionsViewBuilder: (context, onSelected, options) => Align(
        alignment: Alignment.topLeft,
        child: Material(
          elevation: 4,
          color: BColors.surfaceContainer,
          borderRadius: BorderRadius.circular(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 280, maxWidth: 300),
            child: ListView(
              padding: EdgeInsets.zero,
              shrinkWrap: true,
              children: [
                for (final hit in options)
                  ListTile(
                    dense: true,
                    title: Text(hit.title,
                        maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text(hit.url,
                        maxLines: 1, overflow: TextOverflow.ellipsis),
                    onTap: () => onSelected(hit),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}