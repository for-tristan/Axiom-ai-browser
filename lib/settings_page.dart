import 'package:flutter/material.dart';

import 'theme.dart';
import 'common.dart';

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  String _tab = 'General';
  bool _confirmQuit = false;
  bool _preloadShortcuts = true;
  bool _openExternalInBackground = true;
  bool _spellCheck = true;

  void _snack(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tabs = [
      _SettingsTabData('General', Icons.tune),
      _SettingsTabData('Appearance', Icons.palette),
      _SettingsTabData('Search', Icons.search),
      _SettingsTabData('Privacy', Icons.shield),
      _SettingsTabData('Downloads', Icons.download),
      _SettingsTabData('Shortcuts', Icons.keyboard),
    ];

    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            BrowserTopBar(
              address: 'browser://settings/general',
              onBack: () => Navigator.of(context).pop(),
              onMenu: () => _snack('Main menu'),
            ),
            SizedBox(
              height: 52,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(
                  horizontal: BSpace.md,
                  vertical: BSpace.xs,
                ),
                children: [
                  for (final tab in tabs)
                    Padding(
                      padding: const EdgeInsets.only(right: BSpace.xs),
                      child: _SettingsTab(
                        data: tab,
                        selected: _tab == tab.name,
                        onTap: () => setState(() => _tab = tab.name),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(BSpace.md),
                child: _tab == 'General'
                    ? _GeneralSettings(
                        confirmQuit: _confirmQuit,
                        preloadShortcuts: _preloadShortcuts,
                        openExternalInBackground: _openExternalInBackground,
                        spellCheck: _spellCheck,
                        onConfirmQuitChanged: (value) =>
                            setState(() => _confirmQuit = value),
                        onPreloadChanged: (value) =>
                            setState(() => _preloadShortcuts = value),
                        onOpenExternalChanged: (value) =>
                            setState(() => _openExternalInBackground = value),
                        onSpellCheckChanged: (value) =>
                            setState(() => _spellCheck = value),
                      )
                    : Center(
                        child: Padding(
                          padding: const EdgeInsets.all(BSpace.xl),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                _tab == 'Appearance'
                                    ? Icons.palette
                                    : _tab == 'Search'
                                    ? Icons.search
                                    : _tab == 'Privacy'
                                    ? Icons.shield
                                    : _tab == 'Downloads'
                                    ? Icons.download
                                    : Icons.keyboard,
                                size: 36,
                                color: BColors.onSurfaceVariant,
                              ),
                              const SizedBox(height: BSpace.md),
                              Text(
                                '$_tab settings',
                                style: BTypography.title(),
                              ),
                              const SizedBox(height: BSpace.xs),
                              Text(
                                'This screen is not part of the mobile General design.',
                                textAlign: TextAlign.center,
                                style: BTypography.bodySmallMuted(),
                              ),
                            ],
                          ),
                        ),
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SettingsTabData {
  const _SettingsTabData(this.name, this.icon);
  final String name;
  final IconData icon;
}

class _SettingsTab extends StatelessWidget {
  const _SettingsTab({
    required this.data,
    required this.selected,
    required this.onTap,
  });

  final _SettingsTabData data;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: BSpace.md, vertical: 7),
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
            Icon(
              data.icon,
              size: 16,
              color: selected ? BColors.primary90 : BColors.onSurfaceVariant,
            ),
            const SizedBox(width: BSpace.xs),
            Text(
              data.name,
              style: BTypography.labelSmall(
                color: selected ? BColors.primary90 : BColors.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _GeneralSettings extends StatelessWidget {
  const _GeneralSettings({
    required this.confirmQuit,
    required this.preloadShortcuts,
    required this.openExternalInBackground,
    required this.spellCheck,
    required this.onConfirmQuitChanged,
    required this.onPreloadChanged,
    required this.onOpenExternalChanged,
    required this.onSpellCheckChanged,
  });

  final bool confirmQuit;
  final bool preloadShortcuts;
  final bool openExternalInBackground;
  final bool spellCheck;
  final ValueChanged<bool> onConfirmQuitChanged;
  final ValueChanged<bool> onPreloadChanged;
  final ValueChanged<bool> onOpenExternalChanged;
  final ValueChanged<bool> onSpellCheckChanged;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('General', style: BTypography.headline()),
        const SizedBox(height: BSpace.xs),
        Text(
          'Configure startup behavior, homepage defaults, new tab preferences, and language.',
          style: BTypography.bodySmallMuted(),
        ),
        const SizedBox(height: BSpace.lg),

        // Startup Behavior
        Text(
          'Startup Behavior',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('On startup', style: BTypography.title()),
                  const SizedBox(height: 2),
                  Text(
                    'Choose what Browser opens when launching a new browser session.',
                    style: BTypography.bodySmallMuted(),
                  ),
                ],
              ),
              const SizedBox(height: BSpace.sm),
              RadioOption(
                title: 'Open New Tab page',
                selected: true,
                onTap: () {},
              ),
              RadioOption(title: 'Continue where you left off', onTap: () {}),
              RadioOption(title: 'Open a specific set of pages', onTap: () {}),
              const SizedBox(height: BSpace.sm),
              const Divider(height: 1, color: BColors.outlineSubtle),
              const SizedBox(height: BSpace.sm),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Homepage Default', style: BTypography.title()),
                  const SizedBox(height: 2),
                  Text(
                    'Destination opened by the Home shortcut and new windows.',
                    style: BTypography.bodySmallMuted(),
                  ),
                ],
              ),
              const SizedBox(height: BSpace.sm),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      decoration: const InputDecoration(
                        hintText: 'browser://newtab',
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: BSpace.sm),
                  OutlinedButton(
                    onPressed: () {},
                    child: const Text('Open homepage'),
                  ),
                ],
              ),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
        // New Tab Behavior
        Text(
          'New Tab Behavior',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('New tab destination', style: BTypography.title()),
                  const SizedBox(height: 2),
                  Text(
                    'Choose what appears when opening a New Tab.',
                    style: BTypography.bodySmallMuted(),
                  ),
                ],
              ),
              const SizedBox(height: BSpace.sm),
              RadioOption(
                title: 'Open Browser Home',
                selected: true,
                onTap: () {},
              ),
              RadioOption(title: 'Open blank page', onTap: () {}),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
        // Browser Behavior
        Text(
          'Browser Behavior',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            children: [
              ToggleRow(
                title: 'Confirm before quitting',
                subtitle:
                    'Warn when closing the browser with multiple active tabs.',
                value: confirmQuit,
                onChanged: onConfirmQuitChanged,
              ),
              const Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Preload frequent shortcuts',
                subtitle: 'Warm Quick Access connections in the background for instant loading.',
                value: preloadShortcuts,
                onChanged: onPreloadChanged,
              ),
              const Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Open external links in background',
                subtitle: 'Keep focus on your current tab from other apps.',
                value: openExternalInBackground,
                onChanged: onOpenExternalChanged,
              ),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
        // Language Preferences
        Text(
          'Language Preferences',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Display language', style: BTypography.title()),
                  const SizedBox(height: 2),
                  Text(
                    'Language used for Browser menus, settings, and AI responses.',
                    style: BTypography.bodySmallMuted(),
                  ),
                ],
              ),
              const SizedBox(height: BSpace.sm),
              DropdownButtonFormField<String>(
                value: 'English (United States)',
                decoration: const InputDecoration(labelText: 'Language'),
                items: const [
                  DropdownMenuItem(
                    value: 'English (United States)',
                    child: Text('English (United States)'),
                  ),
                  DropdownMenuItem(
                    value: 'English (United Kingdom)',
                    child: Text('English (United Kingdom)'),
                  ),
                  DropdownMenuItem(
                    value: '日本語 (Japanese)',
                    child: Text('日本語 (Japanese)'),
                  ),
                  DropdownMenuItem(
                    value: 'Deutsch (German)',
                    child: Text('Deutsch (German)'),
                  ),
                ],
                onChanged: (_) {},
              ),
              const SizedBox(height: BSpace.md),
              const Divider(height: 1, color: BColors.outlineSubtle),
              const SizedBox(height: BSpace.sm),
              ToggleRow(
                title: 'Spell check',
                subtitle:
                    'Highlight spelling errors in web forms and text fields.',
                value: spellCheck,
                onChanged: onSpellCheckChanged,
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}
