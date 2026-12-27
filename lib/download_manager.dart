import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import 'data.dart';
import 'store.dart';

class DownloadManager {
  DownloadManager._();

  static final DownloadManager instance = DownloadManager._();

  final Dio _dio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 20),
      receiveTimeout: const Duration(seconds: 60),
      headers: {
        'User-Agent':
        'Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36',
      },
    ),
  );
  final Map<String, CancelToken> _tokens = <String, CancelToken>{};

  Future<void> start(DownloadStartRequest request) async {
    final url = request.url.toString();
    final downloadsDir = await _downloadsDir();
    final fileName = _safeFileName(
      request.suggestedFilename,
      url,
      request.mimeType,
    );
    final path = '${downloadsDir.path}/$fileName';

    if (url.startsWith('data:')) {
      final bytes = UriData.parse(url).contentAsBytes();
      await File(path).writeAsBytes(bytes);
      await AppStore.instance.addDownload(
        Download(
          id: 'dl-${DateTime.now().microsecondsSinceEpoch}',
          name: fileName,
          type: 'file',
          icon: 'description',
          url: 'data:',
          status: 'completed',
          savedAt: DateTime.now(),
          totalBytes: bytes.length,
          downloadedBytes: bytes.length,
          progress: 100,
          filePath: path,
        ),
      );
      return;
    }

    final id = 'dl-${DateTime.now().microsecondsSinceEpoch}';
    final now = DateTime.now();

    final download = Download(
      id: id,
      name: fileName,
      type: _typeForMime(request.mimeType),
      icon: _iconForFile(fileName, request.mimeType),
      url: url,
      status: 'downloading',
      savedAt: now,
      totalBytes: request.contentLength > 0 ? request.contentLength : 0,
      downloadedBytes: 0,
      progress: 0,
      filePath: path,
    );

    await AppStore.instance.addDownload(download);
    await _run(download, path, id);
  }

  Future<void> _run(Download download, String path, String id) async {
    final token = CancelToken();
    _tokens[id] = token;

    var current = download;
    var lastBytes = 0;
    var lastTotal = current.totalBytes;
    var lastUpdate = DateTime.now();

    try {
      await _dio.download(
        download.url,
        path,
        cancelToken: token,
        onReceiveProgress: (received, total) {
          if (total > 0) {
            lastTotal = total;
          }

          final now = DateTime.now();
          final elapsed = now.difference(lastUpdate).inMilliseconds;
          if (elapsed < 120) return;

          final delta = received - lastBytes;
          final speed = delta <= 0 ? 0.0 : delta * 1000.0 / elapsed;
          final remaining = (speed > 0 && lastTotal > 0)
              ? (lastTotal - received) / speed
              : null;

          final progress = lastTotal > 0
              ? (received / lastTotal * 100).clamp(0.0, 99.0)
              : current.progress;

          final updated = current.copyWith(
            totalBytes: lastTotal > 0 ? lastTotal : current.totalBytes,
            downloadedBytes: received,
            progress: progress,
            speed: speed > 0 ? _formatSpeed(speed) : null,
            remaining: remaining == null ? null : _formatDuration(remaining),
          );
          current = updated;
          lastBytes = received;
          lastUpdate = now;

          unawaited(AppStore.instance.updateDownload(updated));
        },
      );

      var finalBytes = lastTotal > 0 ? lastTotal : current.downloadedBytes;
      try {
        final file = File(path);
        if (await file.exists()) {
          final len = await file.length();
          if (len > 0) {
            finalBytes = len;
            if (lastTotal <= 0) lastTotal = len;
          }
        }
      } catch (_) {}

      final completed = current.copyWith(
        status: 'completed',
        totalBytes: lastTotal > 0 ? lastTotal : finalBytes,
        downloadedBytes: finalBytes,
        progress: 100,
        speed: null,
        remaining: null,
        error: null,
      );
      await AppStore.instance.updateDownload(completed);
    } on DioException catch (error) {
      final cancelled = CancelToken.isCancel(error);
      final failed = current.copyWith(
        status: cancelled ? 'paused' : 'failed',
        error: cancelled
            ? 'Download paused'
            : (error.message?.isNotEmpty ?? false)
            ? error.message!
            : 'Download failed',
        speed: null,
        remaining: null,
      );
      await AppStore.instance.updateDownload(failed);
    } finally {
      _tokens.remove(id);
    }
  }

  Future<void> pause(String id) async {
    final token = _tokens.remove(id);
    if (token != null) {
      try {
        token.cancel('paused');
      } catch (_) {}
    }

    final current = _find(id);
    if (current == null || !current.isActive) return;
    final paused = current.copyWith(
      status: 'paused',
      speed: null,
      remaining: 'Paused',
    );
    await AppStore.instance.updateDownload(paused);
  }

  Future<void> resume(Download download) async {
    if (download.status != 'paused') return;
    final path = download.filePath;
    if (path == null) return;

    final restarted = download.copyWith(
      status: 'downloading',
      progress: 0,
      downloadedBytes: 0,
      speed: null,
      remaining: null,
      error: null,
    );
    await AppStore.instance.updateDownload(restarted);
    await _run(restarted, path, download.id);
  }

  Future<void> retry(Download download) async {
    final downloadsDir = await _downloadsDir();
    final path = download.filePath ??
        '${downloadsDir.path}/${_safeFileName(download.name, download.url, null)}';
    final restarted = download.copyWith(
      status: 'downloading',
      progress: 0,
      downloadedBytes: 0,
      speed: null,
      remaining: null,
      error: null,
      filePath: path,
    );
    await AppStore.instance.deleteDownload(download.id);
    await AppStore.instance.addDownload(restarted);
    await _run(restarted, path, restarted.id);
  }

  Future<void> delete(Download download) async {
    final token = _tokens.remove(download.id);
    if (token != null) {
      try {
        token.cancel('deleted');
      } catch (_) {}
    }
    final path = download.filePath;
    if (path != null) {
      try {
        final file = File(path);
        if (await file.exists()) await file.delete();
      } catch (_) {}
    }
    await AppStore.instance.deleteDownload(download.id);
  }

  Future<void> open(Download download) async {
    final path = download.filePath;
    if (path == null) throw StateError('This download has no file path.');
    final result = await OpenFilex.open(path);
    if (result.type != ResultType.done) {
      throw StateError(result.message);
    }
  }

  Future<Directory> _downloadsDir() async {
    final documents = await getApplicationDocumentsDirectory();
    final directory = Directory('${documents.path}/downloads');
    if (!await directory.exists()) {
      await directory.create(recursive: true);
    }
    return directory;
  }

  Download? _find(String id) {
    for (final download in AppStore.instance.downloads) {
      if (download.id == id) return download;
    }
    return null;
  }

  String _safeFileName(String? suggested, String url, String? mimeType) {
    var name = suggested?.trim() ?? '';
    if (name.isEmpty) {
      final path = Uri.tryParse(url)?.path ?? '';
      final segments =
      path.split('/').where((part) => part.isNotEmpty).toList();
      if (segments.isNotEmpty) name = segments.last;
    }
    name = name.replaceAll(RegExp(r'[<>:"/\\|?*]'), '_').trim();
    if (name.isEmpty) name = 'download.bin';
    if (!name.contains('.')) {
      final extension = _extensionForMime(mimeType);
      if (extension != null) name = '$name$extension';
    }
    return name;
  }

  String? _extensionForMime(String? mimeType) {
    final mime = (mimeType ?? '').toLowerCase();
    if (mime.contains('pdf')) return '.pdf';
    if (mime.contains('zip')) return '.zip';
    if (mime.contains('mp4') || mime.contains('video')) return '.mp4';
    if (mime.contains('json')) return '.json';
    if (mime.contains('javascript') || mime.contains('text/plain')) {
      return '.txt';
    }
    if (mime.contains('image/png')) return '.png';
    if (mime.contains('image/jpeg')) return '.jpg';
    return null;
  }

  String _typeForMime(String? mimeType) {
    final mime = (mimeType ?? '').toLowerCase();
    if (mime.contains('pdf')) return 'pdf';
    if (mime.contains('zip') || mime.contains('archive')) return 'archive';
    if (mime.contains('video')) return 'video';
    if (mime.contains('json') ||
        mime.contains('javascript') ||
        mime.contains('text/plain')) {
      return 'code';
    }
    return 'file';
  }

  String _iconForFile(String fileName, String? mimeType) {
    final lower = fileName.toLowerCase();
    if (lower.endsWith('.pdf')) return 'picture_as_pdf';
    if (lower.endsWith('.zip') ||
        lower.endsWith('.rar') ||
        lower.endsWith('.7z')) {
      return 'folder_zip';
    }
    if (lower.endsWith('.mp4') ||
        lower.endsWith('.mov') ||
        lower.endsWith('.mkv')) {
      return 'movie';
    }
    if (lower.endsWith('.json') ||
        lower.endsWith('.js') ||
        lower.endsWith('.txt') ||
        lower.endsWith('.css') ||
        lower.endsWith('.html')) {
      return 'code';
    }
    return _typeForMime(mimeType) == 'archive' ? 'folder_zip' : 'description';
  }

  String _formatSpeed(double bytesPerSecond) {
    if (bytesPerSecond <= 0) return '0 B/s';
    if (bytesPerSecond < 1024) {
      return '${bytesPerSecond.toStringAsFixed(0)} B/s';
    }
    if (bytesPerSecond < 1024 * 1024) {
      return '${(bytesPerSecond / 1024).toStringAsFixed(1)} KB/s';
    }
    return '${(bytesPerSecond / (1024 * 1024)).toStringAsFixed(1)} MB/s';
  }

  String _formatDuration(double seconds) {
    final total = seconds <= 0 ? 0 : seconds.round();
    if (total < 60) return '${total}s left';
    if (total < 3600) return '${(total / 60).floor()}m ${total % 60}s left';
    return '${(total / 3600).floor()}h ${((total % 3600) / 60).floor()}m left';
  }
}