import 'package:flutter/material.dart';

TextStyle _inter({
  double? fontSize,
  double? height,
  double? letterSpacing,
  FontWeight? fontWeight,
  Color? color,
}) {
  return TextStyle(
    fontFamily: 'Inter',
    fontSize: fontSize,
    height: height,
    letterSpacing: letterSpacing,
    fontWeight: fontWeight,
    color: color,
  );
}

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
  static const primary = Color(0xFF8B7CFF);
  static const onPrimary = Color(0xFF111216);
  static const accentPurple = Color(0xFF8B7CFF);
  static const accentPurpleSoft = Color(0xFF2D284E);
  static const onAccentPurpleSoft = Color(0xFFE4DFFF);
  static const surface = Color(0xFF111216);
  static const onSurface = Color(0xFFF5F5F7);
  static const surfaceContainerLow = Color(0xFF191A20);
  static const onSurfaceContainerLow = Color(0xFFF5F5F7);
  static const surfaceContainer = Color(0xFF22232B);
  static const onSurfaceContainer = Color(0xFFF5F5F7);
  static const surfaceContainerHigh = Color(0xFF2B2C36);
  static const onSurfaceContainerHigh = Color(0xFFF5F5F7);
  static const onSurfaceVariant = Color(0xFF92939F);
  static const outlineSubtle = Color(0xFF262730);
  static const outlineFocus = Color(0xFF8B7CFF);
  static const primary10 = Color(0xFF170065);
  static const primary40 = Color(0xFF5A49CB);
  static const primary60 = Color(0xFF8E7FFF);
  static const primary70 = Color(0xFFAAA0FF);
  static const primary80 = Color(0xFFC7BFFF);
  static const primary90 = Color(0xFFE4DFFF);
  static const neutral10 = Color(0xFF1A1B20);
  static const neutral20 = Color(0xFF2F3035);
  static const neutral30 = Color(0xFF46464B);
  static const neutral60 = Color(0xFF919095);
  static const neutral90 = Color(0xFFE3E2E7);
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
    return _inter(
      fontSize: 28,
      height: 36 / 28,
      letterSpacing: -0.5,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    );
  }

  static TextStyle headline({Color? color, FontWeight? weight}) {
    return _inter(
      fontSize: 18,
      height: 26 / 18,
      letterSpacing: -0.2,
      fontWeight: weight ?? FontWeight.w500,
      color: color ?? BColors.onSurface,
    );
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
    brightness: Brightness.dark,
    scaffoldBackgroundColor: BColors.surface,
    colorScheme: const ColorScheme.dark(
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
      bodyColor: BColors.onSurface,
      displayColor: BColors.onSurface,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: BColors.surfaceContainerLow,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: BColors.outlineSubtle),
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
        side: const BorderSide(color: BColors.outlineSubtle),
        minimumSize: const Size(48, 40),
        shape: RoundedRectangleBorder(borderRadius: BRadius.md),
        textStyle: BTypography.labelSmall(),
      ),
    ),
    dividerTheme: const DividerThemeData(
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
  color: selected ? BColors.accentPurpleSoft : const Color(0xFF1A1B22),
  border: Border.all(color: selected ? BColors.primary : BColors.outlineSubtle),
  borderRadius: BRadius.md,
);

class BCard extends StatelessWidget {
  const BCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(BSpace.lg),
    this.border = true,
    this.gradient = true,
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
            ? const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF1D1E26), Color(0xFF17181E)],
        )
            : null,
        color: gradient ? null : BColors.surfaceContainerLow,
        border: border
            ? Border.all(color: BColors.outlineSubtle.withValues(alpha: 0.9))
            : null,
        borderRadius: BRadius.lg,
        boxShadow: const [
          BoxShadow(
            color: Color(0x33000000),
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
