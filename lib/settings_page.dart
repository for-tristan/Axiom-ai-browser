import 'package:flutter/material.dart';

import 'app_settings.dart' hide AxiomApi;
import 'axiom_api.dart';
import 'common.dart';
import 'main_menu_sheet.dart';
import 'tabs_manager.dart';
import 'theme.dart';
import 'workspace_page.dart';

const List<String> _kLanguages = [
  'English (United States)',
  'English (United Kingdom)',
  '日本語 (Japanese)',
  'Deutsch (German)',
];

/// Settings page with all six tabs from the design: General, Appearance,
/// Search, Privacy, Downloads, Shortcuts. Everything is persisted through
/// [AppSettings]. The General tab follows the mobile design screen 07.
class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  String _tab = 'General';
  String _query = '';
  final TextEditingController _homepageController = TextEditingController();
  final TextEditingController _apiUrlController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _homepageController.text = AppSettings.instance.homepageUrl;
    _apiUrlController.text = AppSettings.instance.apiUrl;
  }

  @override
  void dispose() {
    _homepageController.dispose();
    _apiUrlController.dispose();
    super.dispose();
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
        onDownloads: () => TabRouter.openPage(context, TabKind.downloads),
        onSettings: () {},
        onClearData: () => _snack('Open History or Downloads to clear data'),
      ),
    );
  }

  Future<void> _update(void Function(AppSettings s) mutate) async {
    await AppSettings.instance.update(mutate);
  }

  Future<void> _openHomepage() async {
    final url = _homepageController.text.trim();
    if (url.isEmpty) {
      _snack('Enter a homepage URL first');
      return;
    }
    await _update((s) => s.homepageUrl = url);
    _snack('Homepage set to $url');
  }

  Future<void> _testBackend() async {
    // Save whatever is typed in the field first, so the test always uses it.
    final typed = _apiUrlController.text.trim();
    if (typed.isNotEmpty && typed != AppSettings.instance.apiUrl) {
      await _update((s) => s.apiUrl = typed);
      AxiomApi.instance.reset();
    }
    _snack('Contacting ${AppSettings.instance.apiUrl} …');
    final ok = await AxiomApi.instance.checkHealth();
    if (!mounted) return;
    _snack(
      ok
          ? 'AI backend reachable ✓'
          : 'AI backend unreachable — check the address or start FastAPI',
    );
  }

  @override
  Widget build(BuildContext context) {
    const tabs = {
      _SettingsTabData('General', Icons.tune): 'startup homepage new tab language spell quit',
      _SettingsTabData('Appearance', Icons.palette): 'theme dark light tab cards',
      _SettingsTabData('Search', Icons.search): 'engine google suggestions',
      _SettingsTabData('Privacy', Icons.shield): 'security trackers https history track',
      _SettingsTabData('Downloads', Icons.download): 'files save notify',
      _SettingsTabData('Shortcuts', Icons.keyboard): 'keyboard address',
      _SettingsTabData('Bookmarks', Icons.bookmarks): 'saved folders',
      _SettingsTabData('History', Icons.history): 'visited clear',
      _SettingsTabData('AI Assistant', Icons.smart_toy_outlined): 'backend server url api',
      _SettingsTabData('Workspaces', Icons.workspaces_outline): 'files reports',
      _SettingsTabData('About', Icons.info_outline): 'reset version',
    };
    final matches = [
      for (final e in tabs.entries)
        if ('${e.key.name} ${e.value}'.toLowerCase().contains(_query)) e.key,
    ];
    final wide = MediaQuery.sizeOf(context).width >= 720;
    final chips = [
      for (final tab in matches)
        Padding(
          padding: const EdgeInsets.all(BSpace.xs / 2),
          child: _SettingsTab(
            data: tab,
            selected: _tab == tab.name,
            onTap: () => setState(() => _tab = tab.name),
          ),
        ),
    ];
    final content = SingleChildScrollView(
      padding: const EdgeInsets.all(BSpace.md),
      child: ListenableBuilder(
                  listenable: AppSettings.instance,
                  builder: (context, _) {
                    final s = AppSettings.instance;
                    return switch (_tab) {
                      'AI Assistant' => _link('AI backend', 'Address of the Axiom server', [
                        TextField(
                          controller: _apiUrlController,
                          decoration: const InputDecoration(labelText: 'Server URL'),
                        ),
                        FilledButton(onPressed: _testBackend, child: const Text('Save and test')),
                      ]),
                      'Bookmarks' => _link('Bookmarks', 'Manage saved pages and folders', [
                        FilledButton(
                          onPressed: () => TabRouter.openPage(context, TabKind.bookmarks),
                          child: const Text('Open Bookmarks'),
                        ),
                      ]),
                      'History' => _link('History', 'View or clear visited pages', [
                        FilledButton(
                          onPressed: () => TabRouter.openPage(context, TabKind.history),
                          child: const Text('Open History'),
                        ),
                      ]),
                      'Workspaces' => _link('Workspaces', 'Files and search reports', [
                        FilledButton(
                          onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                              builder: (_) => const WorkspacePage())),
                          child: const Text('Open Workspaces'),
                        ),
                      ]),
                      'About' => _link('Axiom AI Browser', 'Reset keeps your bookmarks, history and server URL.', [
                        OutlinedButton(onPressed: _confirmReset, child: const Text('Reset settings')),
                      ]),
                      'Shortcuts' => _ShortcutsSettings(
                        settings: s,
                        onChanged: _update,
                      ),
                      'General' => _GeneralSettings(
                        settings: s,
                        homepageController: _homepageController,
                        apiUrlController: _apiUrlController,
                        onChanged: _update,
                        onOpenHomepage: _openHomepage,
                        onTestBackend: _testBackend,
                      ),
                      'Appearance' => _AppearanceSettings(
                        settings: s,
                        onChanged: _update,
                      ),
                      'Search' => _SearchSettings(
                        settings: s,
                        onChanged: _update,
                      ),
                      'Privacy' => _PrivacySettings(
                        settings: s,
                        onChanged: _update,
                      ),
                      'Downloads' => _DownloadsSettings(
                        settings: s,
                        onChanged: _update,
                      ),
                      _ => const SizedBox.shrink(),
                    };
                  },
                ),
    );

    return Scaffold(
      backgroundColor: BColors.surface,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            BrowserTopBar(
              address: 'browser://settings/${_tab.toLowerCase()}',
              onBack: () => Navigator.of(context).pop(),
              onMenu: _showMenu,
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(BSpace.md, BSpace.sm, BSpace.md, 0),
              child: TextField(
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: 'Search settings',
                ),
                onChanged: (value) => setState(() {
                  _query = value.trim().toLowerCase();
                  for (final e in tabs.entries) {
                    if (_query.isNotEmpty &&
                        '${e.key.name} ${e.value}'.toLowerCase().contains(_query)) {
                      _tab = e.key.name;
                      break;
                    }
                  }
                }),
              ),
            ),
            if (!wide)
              SizedBox(
                height: 52,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: BSpace.md, vertical: BSpace.xs),
                  children: chips,
                ),
              ),
            Expanded(
              child: wide
                  ? Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        SizedBox(
                          width: 200,
                          child: ListView(
                            padding: const EdgeInsets.all(BSpace.sm),
                            children: chips,
                          ),
                        ),
                        Expanded(child: content),
                      ],
                    )
                  : content,
            ),
          ],
        ),
      ),
    );
  }

  Widget _link(String title, String subtitle, List<Widget> children) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: BTypography.title()),
          const SizedBox(height: BSpace.xs),
          Text(subtitle, style: BTypography.bodySmallMuted()),
          for (final child in children)
            Padding(padding: const EdgeInsets.only(top: BSpace.md), child: child),
        ],
      );

  Future<void> _confirmReset() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Reset settings?'),
        content: const Text('All preferences return to their defaults.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(dialog, true), child: const Text('Reset')),
        ],
      ),
    );
    if (ok != true) return;
    await AppSettings.instance.resetToDefaults();
    if (!mounted) return;
    _homepageController.text = AppSettings.instance.homepageUrl;
    _snack('Settings reset');
  }
}

typedef _SettingsMutator =
Future<void> Function(void Function(AppSettings s) mutate);

// ---------------------------------------------------------------------------
// General (mobile design 07)
// ---------------------------------------------------------------------------

class _GeneralSettings extends StatelessWidget {
  const _GeneralSettings({
    required this.settings,
    required this.homepageController,
    required this.apiUrlController,
    required this.onChanged,
    required this.onOpenHomepage,
    required this.onTestBackend,
  });

  final AppSettings settings;
  final TextEditingController homepageController;
  final TextEditingController apiUrlController;
  final _SettingsMutator onChanged;
  final VoidCallback onOpenHomepage;
  final VoidCallback onTestBackend;

  @override
  Widget build(BuildContext context) {
    final s = settings;
    final language = _kLanguages.contains(s.displayLanguage)
        ? s.displayLanguage
        : _kLanguages.first;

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

        Text(
          'Startup Behavior',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('On startup', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Choose what Browser opens when launching a new browser session.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              RadioOption(
                title: 'Open New Tab page',
                selected: s.startupMode == 'newTab',
                onTap: () => onChanged((x) => x.startupMode = 'newTab'),
              ),
              RadioOption(
                title: 'Continue where you left off',
                selected: s.startupMode == 'continue',
                onTap: () => onChanged((x) => x.startupMode = 'continue'),
              ),
              RadioOption(
                title: 'Open a specific set of pages',
                selected: s.startupMode == 'specificPages',
                onTap: () => onChanged((x) => x.startupMode = 'specificPages'),
              ),
              const SizedBox(height: BSpace.sm),
              Divider(height: 1, color: BColors.outlineSubtle),
              const SizedBox(height: BSpace.sm),
              Text('Homepage Default', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Destination opened by the Home shortcut and new windows.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: homepageController,
                      style: BTypography.monoSmall(color: BColors.onSurface),
                      decoration: const InputDecoration(
                        hintText: 'browser://home',
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: BSpace.sm),
                  OutlinedButton(
                    onPressed: onOpenHomepage,
                    child: const Text('Open homepage'),
                  ),
                ],
              ),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
        Text(
          'New Tab Behavior',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('New tab destination', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Choose what appears when opening a New Tab.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              RadioOption(
                title: 'Open Browser Home',
                selected: s.newTabDestination == 'browserHome',
                onTap: () =>
                    onChanged((x) => x.newTabDestination = 'browserHome'),
              ),
              RadioOption(
                title: 'Open blank page',
                selected: s.newTabDestination == 'blank',
                onTap: () => onChanged((x) => x.newTabDestination = 'blank'),
              ),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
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
                value: s.confirmQuit,
                onChanged: (v) => onChanged((x) => x.confirmQuit = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Preload frequent shortcuts',
                subtitle:
                'Warm Quick Access connections in the background for instant loading.',
                value: s.preloadShortcuts,
                onChanged: (v) => onChanged((x) => x.preloadShortcuts = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Open external links in background',
                subtitle: 'Keep focus on your current tab from other apps.',
                value: s.openExternalInBackground,
                onChanged: (v) =>
                    onChanged((x) => x.openExternalInBackground = v),
              ),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
        Text(
          'Language Preferences',
          style: BTypography.label(color: BColors.neutral90),
        ),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Display language', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Language used for Browser menus, settings, and AI responses.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              DropdownButtonFormField<String>(
                initialValue: language,
                decoration: const InputDecoration(labelText: 'Language'),
                items: [
                  for (final item in _kLanguages)
                    DropdownMenuItem<String>(value: item, child: Text(item)),
                ],
                onChanged: (value) {
                  if (value != null) {
                    onChanged((x) => x.displayLanguage = value);
                  }
                },
              ),
              const SizedBox(height: BSpace.md),
              Divider(height: 1, color: BColors.outlineSubtle),
              const SizedBox(height: BSpace.sm),
              ToggleRow(
                title: 'Spell check',
                subtitle:
                'Highlight spelling errors in web forms and text fields.',
                value: s.spellCheck,
                onChanged: (v) => onChanged((x) => x.spellCheck = v),
              ),
            ],
          ),
        ),

        const SizedBox(height: BSpace.lg),
        Text('AI Backend', style: BTypography.label(color: BColors.neutral90)),
        const SizedBox(height: BSpace.xs),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Axiom backend address', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'FastAPI server used by AI chat. On the Android emulator use '
                    'http://10.0.2.2:8000; on a real device use your computer\'s '
                    'LAN IP or an ngrok URL. Override at build time with '
                    '--dart-define=API_URL=...',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              TextField(
                controller: apiUrlController,
                keyboardType: TextInputType.url,
                autocorrect: false,
                style: BTypography.monoSmall(color: BColors.onSurface),
                decoration: const InputDecoration(
                  hintText: 'http://10.0.2.2:8000',
                  isDense: true,
                ),
                onSubmitted: (value) => onChanged((x) {
                  x.apiUrl = value.trim();
                  AxiomApi.instance.reset();
                }),
              ),
              const SizedBox(height: BSpace.sm),
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: onTestBackend,
                  icon: const Icon(Icons.cloud_sync_outlined, size: 16),
                  label: const Text('Test connection'),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

class _AppearanceSettings extends StatelessWidget {
  const _AppearanceSettings({required this.settings, required this.onChanged});

  final AppSettings settings;
  final _SettingsMutator onChanged;

  @override
  Widget build(BuildContext context) {
    final s = settings;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Appearance', style: BTypography.headline()),
        const SizedBox(height: BSpace.xs),
        Text(
          'Theme, density, and visual hints across the browser.',
          style: BTypography.bodySmallMuted(),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Theme', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Axiom is designed dark-first; Light is derived from the same palette.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              RadioOption(
                title: 'Dark (default)',
                selected: s.themeMode == 'dark',
                onTap: () => onChanged((x) => x.themeMode = 'dark'),
              ),
              RadioOption(
                title: 'Light',
                selected: s.themeMode == 'light',
                onTap: () => onChanged((x) => x.themeMode = 'light'),
              ),
              RadioOption(
                title: 'Follow system',
                selected: s.themeMode == 'system',
                onTap: () => onChanged((x) => x.themeMode = 'system'),
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Accent Color', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Applied across tabs, controls and highlights.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              Wrap(
                spacing: BSpace.sm,
                runSpacing: BSpace.xs,
                children: [
                  for (final e in BColors.accents.entries)
                    ChoiceChip(
                      showCheckmark: false,
                      avatar: CircleAvatar(
                        radius: 6,
                        backgroundColor:
                            Color(BColors.isDark ? e.value.$1 : e.value.$2),
                      ),
                      label: Text(e.key),
                      selected: s.accentColor == e.key,
                      selectedColor: BColors.accentPurpleSoft,
                      onSelected: (_) =>
                          onChanged((x) => x.accentColor = e.key),
                    ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            children: [
              ToggleRow(
                title: 'Show bookmark hints',
                subtitle: 'Surface folder names on Quick Access tiles.',
                value: s.showBookmarkBarHints,
                onChanged: (v) => onChanged((x) => x.showBookmarkBarHints = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Compact tab cards',
                subtitle: 'Fit more tab previews in the switcher grid.',
                value: s.compactTabCards,
                onChanged: (v) => onChanged((x) => x.compactTabCards = v),
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

class _SearchSettings extends StatelessWidget {
  const _SearchSettings({required this.settings, required this.onChanged});

  final AppSettings settings;
  final _SettingsMutator onChanged;

  @override
  Widget build(BuildContext context) {
    final s = settings;
    const engines = <String, String>{
      'google': 'Google',
      'duckduckgo': 'DuckDuckGo',
      'bing': 'Bing',
      'brave': 'Brave Search',
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Search', style: BTypography.headline()),
        const SizedBox(height: BSpace.xs),
        Text(
          'Default search engine and search suggestions.',
          style: BTypography.bodySmallMuted(),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Search engine', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Used when you type terms instead of a URL in the address bar.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              for (final entry in engines.entries)
                RadioOption(
                  title: entry.value,
                  selected: s.searchEngine == entry.key,
                  onTap: () => onChanged((x) => x.searchEngine = entry.key),
                ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: ToggleRow(
            title: 'AI suggestions in search',
            subtitle: 'Offer AI completions while typing in the address bar.',
            value: s.aiSuggestionsInSearch,
            onChanged: (v) => onChanged((x) => x.aiSuggestionsInSearch = v),
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Privacy
// ---------------------------------------------------------------------------

class _PrivacySettings extends StatelessWidget {
  const _PrivacySettings({required this.settings, required this.onChanged});

  final AppSettings settings;
  final _SettingsMutator onChanged;

  @override
  Widget build(BuildContext context) {
    final s = settings;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Privacy', style: BTypography.headline()),
        const SizedBox(height: BSpace.xs),
        Text(
          'Tracking protection, secure connections, and history retention.',
          style: BTypography.bodySmallMuted(),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            children: [
              ToggleRow(
                title: 'Block trackers',
                subtitle: 'Stop known trackers from loading on visited pages.',
                value: s.blockTrackers,
                onChanged: (v) => onChanged((x) => x.blockTrackers = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'HTTPS-only mode',
                subtitle: 'Prefer encrypted connections when available.',
                value: s.httpsOnly,
                onChanged: (v) => onChanged((x) => x.httpsOnly = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Save browsing history',
                subtitle: 'Record visited pages for the History screen.',
                value: s.saveHistory,
                onChanged: (v) => onChanged((x) => x.saveHistory = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Clear history on exit',
                subtitle: 'Wipe local browsing data when the app closes.',
                value: s.clearOnExit,
                onChanged: (v) => onChanged((x) => x.clearOnExit = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Send “Do Not Track”',
                subtitle: 'Request sites not to track your activity.',
                value: s.doNotTrack,
                onChanged: (v) => onChanged((x) => x.doNotTrack = v),
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Downloads
// ---------------------------------------------------------------------------

class _DownloadsSettings extends StatelessWidget {
  const _DownloadsSettings({required this.settings, required this.onChanged});

  final AppSettings settings;
  final _SettingsMutator onChanged;

  @override
  Widget build(BuildContext context) {
    final s = settings;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Downloads', style: BTypography.headline()),
        const SizedBox(height: BSpace.xs),
        Text(
          'Where files land and how you are notified.',
          style: BTypography.bodySmallMuted(),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            children: [
              ToggleRow(
                title: 'Ask where to save each file',
                subtitle: 'Confirm the folder before a download starts.',
                value: s.askWhereToSave,
                onChanged: (v) => onChanged((x) => x.askWhereToSave = v),
              ),
              Divider(height: BSpace.md, color: BColors.outlineSubtle),
              ToggleRow(
                title: 'Notify when complete',
                subtitle: 'Show a message when a file finishes downloading.',
                value: s.notifyWhenComplete,
                onChanged: (v) => onChanged((x) => x.notifyWhenComplete = v),
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Shortcuts (keyboard/gesture hints)
// ---------------------------------------------------------------------------

class _ShortcutsSettings extends StatelessWidget {
  const _ShortcutsSettings({required this.settings, required this.onChanged});

  final AppSettings settings;
  final _SettingsMutator onChanged;

  @override
  Widget build(BuildContext context) {
    final s = settings;
    const shortcuts = <String, String>{
      'Ctrl/Cmd + L': 'Focus the address bar',
      'Ctrl/Cmd + K': 'Focus AI search',
      'Ctrl/Cmd + T': 'New tab',
      'Ctrl/Cmd + W': 'Close tab',
      'Ctrl/Cmd + F': 'Find in page',
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Shortcuts', style: BTypography.headline()),
        const SizedBox(height: BSpace.xs),
        Text(
          'Where focus lands on a new tab, plus available keyboard shortcuts.',
          style: BTypography.bodySmallMuted(),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('New tab focus', style: BTypography.title()),
              const SizedBox(height: 2),
              Text(
                'Which field is ready for typing when a new tab opens.',
                style: BTypography.bodySmallMuted(),
              ),
              const SizedBox(height: BSpace.sm),
              RadioOption(
                title: 'Address bar',
                selected: s.newTabSearchFocus == 'addressBar',
                onTap: () =>
                    onChanged((x) => x.newTabSearchFocus = 'addressBar'),
              ),
              RadioOption(
                title: 'AI search',
                selected: s.newTabSearchFocus == 'aiSearch',
                onTap: () => onChanged((x) => x.newTabSearchFocus = 'aiSearch'),
              ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.lg),
        SectionCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Keyboard shortcuts', style: BTypography.title()),
              const SizedBox(height: BSpace.sm),
              for (final entry in shortcuts.entries)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    children: [
                      SizedBox(
                        width: 120,
                        child: Text(
                          entry.key,
                          style: BTypography.monoSmall(
                            color: BColors.onSurface,
                          ),
                        ),
                      ),
                      Expanded(
                        child: Text(
                          entry.value,
                          style: BTypography.bodySmallMuted(),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: BSpace.xl),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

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