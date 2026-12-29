import 'package:flutter/material.dart';

TextStyle _inter({
  double? fontSize,
  double? height,
  double? letterSpacing,
  FontWeight? fontWeight,
  Color? color,
}) {
  return TextStyle(
    fontFamily: 'Plus Jakarta Sans',
    fontFamilyFallback: const ['Inter'],
    fontVariations: [FontVariation('wght', (fontWeight ?? FontWeight.w400).value.toDouble())],
    fontSize: fontSize,
    height: height,
    letterSpacing: letterSpacing,
    fontWeight: fontWeight,
    color: color,
  );
}

TextStyle _serif(TextStyle base) => base.copyWith(
  fontFamily: 'Fraunces',
  fontFamilyFallback: const ['Plus Jakarta Sans'],
);

TextStyle _mono({
  double? fontSize,
  double? height,
  double? letterSpacing,
  FontWeight? fontWeight,
  Color? color,
}) {
  return TextStyle(
    fontFamily: 'Source Code Pro',
    fontSize: fontSize,
    height: height,
    letterSpacing: letterSpacing,
    fontWeight: fontWeight,
    color: color,
  );
}

/// Design tokens for the Browser UI (Stitch mobile exports).
class BColors {
  /// Set by BrowserApp from the saved theme mode.
  static bool isDark = true;
  static Color _c(int d, int l) => Color(isDark ? d : l);

  /// Accent choices: name to (dark mode, light mode) color.
  static const accents = <String, (int, int)>{
    'Terracotta': (0xFFC2562F, 0xFFB44A26),
    'Violet': (0xFF8B7CFF, 0xFF6A58E0),
    'Cobalt': (0xFF3B82F6, 0xFF1D63D8),
    'Jade': (0xFF14B8A6, 0xFF0D8A7C),
    'Ember': (0xFFF59E0B, 0xFFB86E00),
  };
  static String accent = 'Terracotta';
  static Color get _accent {
    final (d, l) = accents[accent] ?? accents['Terracotta']!;
    return _c(d, l);
  }

  /// A lighter shade on dark backgrounds, a darker one on light.
  static Color _tone(double amount) => Color.lerp(
      _accent, isDark ? const Color(0xFFFFFFFF) : const Color(0xFF000000), amount)!;

  static Color get primary => _accent;
  static Color get onPrimary => _c(0xFFFFFFFF, 0xFFFFFFFF);
  static Color get accentPurple => _accent;
  static Color get accentPurpleSoft => _accent.withValues(alpha: isDark ? 0.22 : 0.12);
  static Color get onAccentPurpleSoft => _c(0xFFF5F3EE, 0xFF1A1816);
  static Color get surface => _c(0xFF161514, 0xFFF5F3EE);
  static Color get onSurface => _c(0xFFF5F3EE, 0xFF1A1816);
  static Color get surfaceContainerLow => _c(0xFF1C1A19, 0xFFEDEAE3);
  static Color get onSurfaceContainerLow => _c(0xFFF5F3EE, 0xFF1A1816);
  static Color get surfaceContainer => _c(0xFF22201E, 0xFFFDFCFA);
  static Color get onSurfaceContainer => _c(0xFFF5F3EE, 0xFF1A1816);
  static Color get surfaceContainerHigh => _c(0xFF2C2926, 0xFFE4E0D8);
  static Color get onSurfaceContainerHigh => _c(0xFFF5F3EE, 0xFF1A1816);
  static Color get onSurfaceVariant => _c(0xFF9E9891, 0xFF69635D);
  static Color get outlineSubtle => _c(0xFF2E2B28, 0xFFDAD5CC);
  static Color get outlineFocus => _c(0xFFC2562F, 0xFFB44A26);
  static Color get primary10 => Color.lerp(_accent, const Color(0xFF000000), 0.7)!;
  static Color get primary40 => Color.lerp(_accent, const Color(0xFF000000), 0.3)!;
  static Color get primary60 => _accent;
  static Color get primary70 => _tone(0.2);
  static Color get primary80 => _tone(0.45);
  static Color get primary90 => _tone(0.75);
  static Color get neutral10 => _c(0xFF1C1A19, 0xFFEDEAE3);
  static Color get neutral20 => _c(0xFF302D2A, 0xFFE4E0D8);
  static Color get neutral30 => _c(0xFF46423E, 0xFFCFC9C0);
  static Color get neutral60 => _c(0xFF918B85, 0xFF7C766F);
  static Color get neutral90 => _c(0xFFE6E2DC, 0xFF302D2A);
}

/// Spacing scale from the design (px -> logical px).
class BSpace {
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 24.0;
  static const sectionSm = 32.0;
  static const sectionMd = 44.0;
  static const sectionLg = 56.0;
}

/// Border radii from the design.
class BRadius {
  static final md = BorderRadius.circular(12);
  static final lg = BorderRadius.circular(16);
  static final xl = BorderRadius.circular(20);
  static final full = BorderRadius.circular(9999);
}

class BTypography {
  static TextStyle displayMobile({Color? color, FontWeight? weight}) {
    return _serif(_inter(
      fontSize: 28,
      height: 36 / 28,
      letterSpacing: -0.5,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    ));
  }

  static TextStyle headline({Color? color, FontWeight? weight}) {
    return _serif(_inter(
      fontSize: 18,
      height: 26 / 18,
      letterSpacing: -0.2,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    ));
  }

  static TextStyle title({Color? color, FontWeight? weight}) {
    return _inter(
      fontSize: 15,
      height: 22 / 15,
      letterSpacing: -0.1,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    );
  }

  static TextStyle body({Color? color, FontWeight? weight}) {
    return _inter(
      fontSize: 14,
      height: 20 / 14,
      fontWeight: weight ?? FontWeight.w400,
      color: color ?? BColors.onSurface,
    );
  }

  static TextStyle bodySmall({Color? color, FontWeight? weight}) {
    return _inter(
      fontSize: 13,
      height: 18 / 13,
      fontWeight: weight ?? FontWeight.w400,
      color: color ?? BColors.onSurface,
    );
  }

  static TextStyle label({
    Color? color,
    FontWeight? weight,
    double letterSpacing = 0,
  }) {
    return _inter(
      fontSize: 13,
      height: 18 / 13,
      letterSpacing: letterSpacing,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    );
  }

  static TextStyle labelSmall({Color? color, FontWeight? weight}) {
    return _inter(
      fontSize: 12,
      height: 16 / 12,
      letterSpacing: 0.2,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    );
  }

  static TextStyle monoSmall({Color? color, FontWeight? weight}) {
    return _mono(
      fontSize: 12,
      height: 16 / 12,
      letterSpacing: 0.2,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurfaceVariant,
    );
  }

  static TextStyle bodySmallMuted({Color? color}) =>
      bodySmall(color: color ?? BColors.onSurfaceVariant);
}

ThemeData browserTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: BColors.isDark ? Brightness.dark : Brightness.light,
    scaffoldBackgroundColor: BColors.surface,
    colorScheme: ColorScheme(
      brightness: BColors.isDark ? Brightness.dark : Brightness.light,
      error: const Color(0xFFE5484D),
      onError: Colors.white,
      primary: BColors.primary,
      onPrimary: BColors.onPrimary,
      secondary: BColors.accentPurple,
      onSecondary: BColors.onPrimary,
      surface: BColors.surface,
      onSurface: BColors.onSurface,
      surfaceContainerHighest: BColors.surfaceContainerHigh,
      onSurfaceVariant: BColors.onSurfaceVariant,
      outline: BColors.outlineSubtle,
      outlineVariant: BColors.outlineSubtle,
    ),
    textTheme: ThemeData.light().textTheme.apply(
      fontFamily: 'Plus Jakarta Sans',
      bodyColor: BColors.onSurface,
      displayColor: BColors.onSurface,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: BColors.surfaceContainerLow,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: BColors.outlineSubtle),
      ),
      hintStyle: BTypography.bodySmallMuted(),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: BColors.primary,
        foregroundColor: BColors.onPrimary,
        minimumSize: const Size(48, 40),
        shape: RoundedRectangleBorder(borderRadius: BRadius.md),
        textStyle: BTypography.labelSmall(),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: BColors.onSurface,
        side: BorderSide(color: BColors.outlineSubtle),
        minimumSize: const Size(48, 40),
        shape: RoundedRectangleBorder(borderRadius: BRadius.md),
        textStyle: BTypography.labelSmall(),
      ),
    ),
    dividerTheme: DividerThemeData(
      color: BColors.outlineSubtle,
      thickness: 1,
      space: 1,
    ),
    scrollbarTheme: ScrollbarThemeData(
      thumbColor: WidgetStatePropertyAll(BColors.neutral30),
      trackColor: WidgetStatePropertyAll(BColors.surface),
    ),
  );

  return base;
}

/// Shared “glass” card from the design.
/// Rounded "bubble" used by every list item in the app.
BoxDecoration bubbleDecoration({bool selected = false}) => BoxDecoration(
  color: selected ? BColors.accentPurpleSoft : BColors.surfaceContainer,
  border: Border.all(color: selected ? BColors.primary : BColors.outlineSubtle),
  borderRadius: BRadius.md,
);

class BCard extends StatelessWidget {
  const BCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(BSpace.lg),
    this.border = true,
    this.gradient = false,
  });

  final Widget child;
  final EdgeInsets padding;
  final bool border;
  final bool gradient;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        gradient: gradient
            ? LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [BColors.surfaceContainer, BColors.surfaceContainerLow],
        )
            : null,
        color: gradient ? null : BColors.surfaceContainer,
        border: border
            ? Border.all(color: BColors.outlineSubtle.withValues(alpha: 0.9))
            : null,
        borderRadius: BRadius.lg,
        boxShadow: const [
          BoxShadow(
            color: Color(0x14000000),
            blurRadius: 24,
            offset: Offset(0, 8),
          ),
        ],
      ),
      child: child,
    );
  }
}

class BToolbarButton extends StatelessWidget {
  const BToolbarButton({
    super.key,
    required this.icon,
    this.iconWidget,
    this.onTap,
    this.tooltip,
    this.color,
    this.size = 36,
  });

  final IconData icon;
  final Widget? iconWidget;
  final VoidCallback? onTap;
  final String? tooltip;
  final Color? color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip ?? '',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: SizedBox(
          width: size,
          height: size,
          child: iconWidget ?? Icon(
            icon,
            size: size == 36 ? 20 : 18,
            color: color ?? BColors.onSurfaceVariant,
          ),
        ),
      ),
    );
  }
}