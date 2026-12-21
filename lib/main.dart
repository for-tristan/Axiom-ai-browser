import 'package:flutter/material.dart';

import 'app_settings.dart' show AppSettings;
import 'home_page.dart';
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

class BrowserApp extends StatelessWidget {
  const BrowserApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Browser',
      debugShowCheckedModeBanner: false,
      theme: browserTheme(),
      navigatorObservers: [TabsObserver()],
      home: const SplashScreen(),
    );
  }
}