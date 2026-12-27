import 'theme.dart';
import 'package:flutter/material.dart';

class Bookmark {
  const Bookmark({
    required this.id,
    required this.title,
    required this.url,
    required this.domain,
    required this.folder,
    required this.savedAt,
    required this.icon,
  });

  final String id;
  final String title;
  final String url;
  final String domain;
  final String folder;
  final DateTime savedAt;
  final String icon;

  Bookmark copyWith({String? folder}) {
    return Bookmark(
      id: id,
      title: title,
      url: url,
      domain: domain,
      folder: folder ?? this.folder,
      savedAt: savedAt,
      icon: icon,
    );
  }
}

class HistoryEntry {
  const HistoryEntry({
    required this.id,
    required this.title,
    required this.url,
    required this.timestamp,
    required this.visits,
    required this.icon,
  });

  final String id;
  final String title;
  final String url;
  final DateTime timestamp;
  final int visits;
  final String icon;

  String get time => formatClock(timestamp);
  String get range => historyRange(timestamp);
  String get groupLabel => historyGroup(timestamp);
}

class Download {
  const Download({
    required this.id,
    required this.name,
    required this.type,
    required this.icon,
    required this.url,
    required this.status,
    required this.savedAt,
    this.totalBytes = 0,
    this.downloadedBytes = 0,
    this.progress = 0,
    this.speed,
    this.remaining,
    this.filePath,
    this.error,
  });

  final String id;
  final String name;
  final String type;
  final String icon;
  final String url;
  final String status;
  final DateTime savedAt;
  final int totalBytes;
  final int downloadedBytes;
  final double progress;
  final String? speed;
  final String? remaining;
  final String? filePath;
  final String? error;

  bool get isActive => status == 'downloading' || status == 'paused';
  bool get isCompleted => status == 'completed';
  bool get isFailed => status == 'failed';

  String get size => formatBytes(totalBytes);
  String get downloadedLabel => formatBytes(downloadedBytes);
  String get date => formatDownloadDate(savedAt);

  Download copyWith({
    int? totalBytes,
    int? downloadedBytes,
    double? progress,
    String? speed,
    String? remaining,
    String? filePath,
    String? status,
    String? error,
  }) {
    return Download(
      id: id,
      name: name,
      type: type,
      icon: icon,
      url: url,
      status: status ?? this.status,
      savedAt: savedAt,
      totalBytes: totalBytes ?? this.totalBytes,
      downloadedBytes: downloadedBytes ?? this.downloadedBytes,
      progress: progress ?? this.progress,
      speed: speed ?? this.speed,
      remaining: remaining ?? this.remaining,
      filePath: filePath ?? this.filePath,
      error: error ?? this.error,
    );
  }
}

const List<String> kBookmarkFolders = [
  'All',
  'Bookmarks Bar',
  'Design Systems',
  'AI Research',
  'Engineering',
  'Other Bookmarks',
];

Map<String, int> bookmarkCounts(List<Bookmark> bookmarks) {
  final counts = <String, int>{'All': bookmarks.length};
  for (final folder in kBookmarkFolders.skip(1)) {
    counts[folder] = bookmarks.where((b) => b.folder == folder).length;
  }
  return counts;
}

Map<String, int> historyRanges(List<HistoryEntry> entries) {
  return {
    'All': entries.length,
    'today': entries.where((e) => e.range == 'today').length,
    'yesterday': entries.where((e) => e.range == 'yesterday').length,
    'week': entries.where((e) => e.range == 'week').length,
    'older': entries.where((e) => e.range == 'older').length,
  };
}

Map<String, int> downloadFilters(List<Download> downloads) {
  return {
    'All': downloads.length,
    'Downloading': downloads.where((d) => d.isActive).length,
    'Completed': downloads.where((d) => d.isCompleted).length,
    'Failed': downloads.where((d) => d.isFailed).length,
  };
}

IconData downloadIcon(String icon) {
  return switch (icon) {
    'folder_zip' => Icons.folder_zip,
    'picture_as_pdf' => Icons.picture_as_pdf,
    'movie' => Icons.movie,
    'code' => Icons.code,
    _ => Icons.description,
  };
}

IconData historyIcon(String icon) {
  return switch (icon) {
    'layers' => Icons.layers,
    'design_services' => Icons.design_services,
    'code' => Icons.code,
    'deployed_code' => Icons.code,
    'bolt' => Icons.bolt,
    'palette' => Icons.palette,
    'cloud_done' => Icons.cloud_done,
    'auto_awesome' => Icons.auto_awesome,
    'text_fields' => Icons.text_fields,
    _ => Icons.history,
  };
}

IconData bookmarkIcon(String icon) {
  return switch (icon) {
    'code' => Icons.code,
    'bolt' => Icons.bolt,
    'palette' => Icons.palette,
    'layers' => Icons.layers,
    'auto_awesome' => Icons.auto_awesome,
    'design_services' => Icons.design_services,
    'terminal' => Icons.terminal,
    'deployed_code' => Icons.code,
    'text_fields' => Icons.text_fields,
    _ => Icons.bookmark,
  };
}

Color bookmarkColor(String domain) {
  if (domain.contains('mozilla') || domain.contains('mdn'))
    return Colors.blueGrey;
  if (domain.contains('raycast')) return Colors.deepOrange;
  if (domain.contains('stripe')) return Colors.indigo;
  if (domain.contains('linear')) return Colors.blue;
  if (domain.contains('anthropic')) return Colors.orange;
  if (domain.contains('figma')) return Colors.pink;
  if (domain.contains('vercel')) return Colors.cyan;
  if (domain.contains('github')) return BColors.onSurface;
  if (domain.contains('rsms')) return Colors.lightGreen;
  return BColorsPrimary;
}

Color get BColorsPrimary => BColors.primary;

List<HistoryEntry> aggregateHistory(List<HistoryEntry> entries) {
  final grouped = <String, List<HistoryEntry>>{};
  for (final entry in entries) {
    grouped.putIfAbsent(entry.url, () => <HistoryEntry>[]).add(entry);
  }
  final aggregated = grouped.entries.map((group) {
    final items = group.value;
    final latest = items
        .map((entry) => entry.timestamp)
        .reduce((a, b) => a.isAfter(b) ? a : b);
    final latestEntry = items.firstWhere(
          (entry) => entry.timestamp == latest,
      orElse: () => items.last,
    );
    return HistoryEntry(
      id: group.key,
      title: latestEntry.title,
      url: group.key,
      timestamp: latest,
      visits: items.length,
      icon: latestEntry.icon,
    );
  }).toList()..sort((a, b) => b.timestamp.compareTo(a.timestamp));
  return aggregated;
}

String formatClock(DateTime time) {
  final hour = time.hour % 12 == 0 ? 12 : time.hour % 12;
  final minute = time.minute.toString().padLeft(2, '0');
  final suffix = time.hour < 12 ? 'AM' : 'PM';
  return '$hour:$minute $suffix';
}

String formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var value = bytes.toDouble();
  var unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  final shown = value >= 10 || unit == 0
      ? value.toStringAsFixed(0)
      : value.toStringAsFixed(1);
  return '$shown ${units[unit]}';
}

String formatDate(DateTime date) {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final target = DateTime(date.year, date.month, date.day);
  final difference = today.difference(target).inDays;
  if (difference == 0) return 'Today';
  if (difference == 1) return 'Yesterday';
  return '${months[date.month - 1]} ${date.day}';
}

String formatDownloadDate(DateTime date) {
  final dateLabel = formatDate(date);
  if (dateLabel == 'Today' || dateLabel == 'Yesterday') {
    return '$dateLabel, ${formatClock(date)}';
  }
  return '${monthsShort(date.month)} ${date.day}, ${formatClock(date)}';
}

String monthsShort(int month) {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return months[month - 1];
}

String historyRange(DateTime time) {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final day = DateTime(time.year, time.month, time.day);
  final difference = today.difference(day).inDays;
  if (difference <= 0) return 'today';
  if (difference == 1) return 'yesterday';
  if (difference <= 7) return 'week';
  return 'older';
}

String historyGroup(DateTime time) {
  const weekdays = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final day = DateTime(time.year, time.month, time.day);
  final difference = today.difference(day).inDays;
  final date =
      '${weekdays[time.weekday - 1]}, ${months[time.month - 1]} ${time.day}';
  if (difference <= 0) return 'Today — $date';
  if (difference == 1) return 'Yesterday — $date';
  if (difference <= 7) return 'Earlier This Week — $date';
  return 'Earlier — $date';
}