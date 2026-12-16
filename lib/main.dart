import 'package:flutter/material.dart';

import 'home_page.dart';
import 'splash_screen.dart';
import 'store.dart';
import 'tabs_manager.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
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