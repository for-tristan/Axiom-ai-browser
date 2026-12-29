import 'package:flutter/material.dart';

import 'app_settings.dart' show AppSettings;
import 'splash_screen.dart';
import 'store.dart';
import 'tabs_manager.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Restore saved settings first (backend address, theme, search engine...)
  // so the app talks to the same Axiom backend after every restart.
  await AppSettings.instance.load();
  await AppStore.instance.load();
  await TabsManager.instance.load();
  runApp(const BrowserApp());
}

class BrowserApp extends StatefulWidget {
  const BrowserApp({super.key});

  @override
  State<BrowserApp> createState() => _BrowserAppState();
}

class _BrowserAppState extends State<BrowserApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    BColors.isDark = _wantsDark();
    BColors.accent = AppSettings.instance.accentColor;
    AppSettings.instance.addListener(_applyTheme);
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    AppSettings.instance.removeListener(_applyTheme);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangePlatformBrightness() => _applyTheme();

  bool _wantsDark() {
    return switch (AppSettings.instance.themeMode) {
      'light' => false,
      'system' =>
      WidgetsBinding.instance.platformDispatcher.platformBrightness ==
          Brightness.dark,
      _ => true,
    };
  }

  void _applyTheme() {
    final dark = _wantsDark();
    final accent = AppSettings.instance.accentColor;
    if (dark == BColors.isDark && accent == BColors.accent) return;
    setState(() {
      BColors.isDark = dark;
      BColors.accent = accent;
    });
    // Rebuild every open screen (including const widgets) with the new colors,
    // without losing navigation or page state.
    void rebuild(Element element) {
      element.markNeedsBuild();
      element.visitChildren(rebuild);
    }

    (context as Element).visitChildren(rebuild);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Browser',
      debugShowCheckedModeBanner: false,
      theme: browserTheme(),
      navigatorObservers: [TabsObserver()],
      builder: (context, child) => ListenableBuilder(
        listenable: AppSettings.instance,
        builder: (context, _) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: TextScaler.linear(
              AppSettings.instance.textScale.clamp(70, 130) / 100,
            ),
          ),
          child: child!,
        ),
      ),
      home: const SplashScreen(),
    );
  }
}