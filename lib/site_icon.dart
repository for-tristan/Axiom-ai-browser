import 'package:flutter/material.dart';

import 'theme.dart';

/// Shows the real favicon of a website. Falls back to [fallbackIcon]
/// while loading, when offline, or when the url is not a web address.
///
/// The icon background matches the app's dark surface color so it blends
/// in with the rest of the UI (no more light/white tile behind the favicon).
class SiteIcon extends StatelessWidget {
  const SiteIcon({
    super.key,
    required this.url,
    required this.fallbackIcon,
    required this.fallbackColor,
    this.size = 40,
    this.radius = 10,
  });

  final String url;
  final IconData fallbackIcon;
  final Color fallbackColor;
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
        color: BColors.surface,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: BColors.outlineSubtle),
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
        // Dark background matching the app's surface color.
        color: BColors.surface,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: BColors.outlineSubtle),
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
              color: BColors.onSurfaceVariant,
            ),
          );
        },
      ),
    );
  }
}