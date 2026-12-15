import 'package:flutter/material.dart';

import 'theme.dart';

/// Shows the real favicon of a website. Falls back to [fallbackIcon]
/// while loading, when offline, or when the url is not a web address.
///
/// By default the icon tile has a TRANSPARENT background and no border,
/// so the favicon sits directly on whatever container it's in — shortcut
/// tile, bookmark card, history row, tabs list, etc. Every SiteIcon across
/// the whole project will look the same: no dark tile behind the icon.
///
/// Pass [backgroundColor] / [borderColor] only if you need to override.
class SiteIcon extends StatelessWidget {
  const SiteIcon({
    super.key,
    required this.url,
    required this.fallbackIcon,
    required this.fallbackColor,
    this.backgroundColor,
    this.borderColor,
    this.size = 40,
    this.radius = 10,
  });

  final String url;
  final IconData fallbackIcon;
  final Color fallbackColor;

  /// Background color of the icon tile. Defaults to transparent so the
  /// favicon blends into its parent container.
  final Color? backgroundColor;

  /// Border color around the icon tile. Defaults to transparent (no border).
  final Color? borderColor;

  final double size;
  final double radius;

  String? _host() {
    var value = url.trim();
    if (value.isEmpty) return null;
    if (!value.contains('://')) value = 'https://$value';
    final uri = Uri.tryParse(value);
    if (uri == null || uri.host.isEmpty) return null;
    if (uri.scheme != 'http' && uri.scheme != 'https') return null;
    return uri.host;
  }

  Widget _fallback() {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: backgroundColor ?? Colors.transparent,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor ?? Colors.transparent),
      ),
      child: Icon(fallbackIcon, size: size * 0.55, color: fallbackColor),
    );
  }

  @override
  Widget build(BuildContext context) {
    final host = _host();
    if (host == null) return _fallback();

    final faviconUrl = 'https://www.google.com/s2/favicons?domain=$host&sz=128';

    return Container(
      width: size,
      height: size,
      padding: EdgeInsets.all(size * 0.16),
      decoration: BoxDecoration(
        // Transparent by default → favicon shows directly on the container.
        color: backgroundColor ?? Colors.transparent,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor ?? Colors.transparent),
      ),
      clipBehavior: Clip.antiAlias,
      child: Image.network(
        faviconUrl,
        fit: BoxFit.contain,
        gaplessPlayback: true,
        errorBuilder: (context, error, stackTrace) => _fallback(),
        loadingBuilder: (context, child, progress) {
          if (progress == null) return child;
          return Center(
            child: Icon(
              fallbackIcon,
              size: size * 0.5,
              color: fallbackColor,
            ),
          );
        },
      ),
    );
  }
}