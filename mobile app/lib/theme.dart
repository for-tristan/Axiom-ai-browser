import 'package:flutter/material.dart';

/// Design tokens for the Axiom Browser shell, mirroring the dark-mode CSS
/// variables in `assets/src/app/styles/base.css` (`html.theme-dark`).
///
/// The Flutter scaffold paints behind the React WebView only during the
/// initial splash; afterwards the React UI owns the whole screen. These
/// colors keep the splash + system bars consistent with the UI's dark theme.
class AxiomColors {
  /// `--bg` in dark mode. The splash cover and the Scaffold background.
  static const bg = Color(0xFF15171A);

  /// `--tab-bar-bg` in dark mode.
  static const tabBarBg = Color(0xFF1F2024);

  /// Legacy alias used by `main.dart`'s scaffold background.
  static const bgTop = bg;

  static const surface = Color(0x14FFFFFF); // rgba(255,255,255,0.08)
  static const surfaceHover = Color(0x21FFFFFF); // rgba(255,255,255,0.13)
  static const border = Color(0x24FFFFFF); // rgba(255,255,255,0.14)

  /// `--text-main` in dark mode.
  static const text = Color(0xFFE6E8EC);

  /// `--text-muted` in dark mode.
  static const textMuted = Color(0xFFB4B9C4);

  /// `--accent-purple` in dark mode flips to white (per base.css).
  /// For the Flutter chrome we keep the brand purple as the Material
  /// primary so focus rings / loaders read as "Axiom".
  static const accent = Color(0xFF7C5CFC);
  static const accentHover = Color(0xFF9B7FFF);

  static const danger = Color(0xFFE5484D);
  static const radius = 16.0;
}
