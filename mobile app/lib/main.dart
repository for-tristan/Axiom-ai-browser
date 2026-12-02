import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'theme.dart';
import 'website_page.dart';

/// Entry point for the Axiom Browser mobile app.
///
/// The app is a thin native shell: a single in-app WebView hosts the React
/// browser UI (built from the latest `apps/frontend` source into a single
/// `assets/web/index.html`), and per-site tabs are rendered by real native
/// WebViews positioned over the React content rect through an `AxiomBridge`
/// JS channel. See `website_page.dart` for the bridge protocol.
void main() {
  WidgetsFlutterBinding.ensureInitialized();

  // Edge-to-edge layout: draw under the status & navigation bars so the
  // browser chrome reaches the screen edges. The React UI handles the
  // safe-area insets itself (env(safe-area-inset-*) in mobile.css).
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);

  // Match the dark browser chrome. The React bundle's <meta name="theme-color">
  // also sets this for the Android status bar.
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: Colors.transparent,
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );

  runApp(const AxiomApp());
}

class AxiomApp extends StatelessWidget {
  const AxiomApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Axiom Browser',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        useMaterial3: true,
        scaffoldBackgroundColor: AxiomColors.bgTop,
        colorScheme: const ColorScheme.dark(primary: AxiomColors.accent),
        textTheme: ThemeData.dark().textTheme.apply(
              bodyColor: AxiomColors.text,
              displayColor: AxiomColors.text,
            ),
      ),
      home: const WebsitePage(),
    );
  }
}
