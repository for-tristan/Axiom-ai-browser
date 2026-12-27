import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'theme.dart';

/// The Axiom mascot (the face from the splash screen) at any size.
/// Set [animate] to make it float and wink.
class AxiomMascot extends StatefulWidget {
  const AxiomMascot({super.key, this.size = 24, this.animate = false});

  final double size;
  final bool animate;

  @override
  State<AxiomMascot> createState() => _AxiomMascotState();
}

class _AxiomMascotState extends State<AxiomMascot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 3600),
  );

  @override
  void initState() {
    super.initState();
    if (widget.animate) _controller.repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: widget.size,
      child: CustomPaint(
        // Sparkle and head are about 23 design units tall.
        painter: MascotPainter(
          _controller,
          3.6,
          unit: widget.size / 24,
          // Middle of sparkle + head, so nothing is clipped.
          centerY: 13.5,
        ),
      ),
    );
  }
}

class MascotPainter extends CustomPainter {
  MascotPainter(
      this.controller,
      this.total, {
        this.unit = 4.4,
        this.centerY = 15,
      })
      : super(repaint: controller);

  /// Pixels per design unit (the design is 28x28).
  final double unit;

  /// Design row placed in the middle of the canvas.
  final double centerY;

  final Animation<double> controller;
  final double total;

  static Color get _bodyFill => BColors.surfaceContainer;
  static Color get _purple => BColors.primary;
  static Color get _sparkle => BColors.primary80;
  static Color get _eye => BColors.onSurface;
  static Color get _smile => BColors.primary70;

  // Timeline (seconds): eyes open, then one eye winks, then home opens.
  static const double _winkStart = 2.0;
  static const double _winkEnd = 2.4;

  @override
  void paint(Canvas canvas, Size size) {
    final t = controller.value * total;
    // Gentle float, the face stays in place.
    final float = math.sin(t * 2 * math.pi / 3.6) * 0.6;

    canvas.save();
    canvas.translate(size.width / 2, size.height / 2);
    canvas.scale(unit);
    canvas.translate(-14, -centerY + float);
    _drawHead(canvas, t);
    canvas.restore();
  }

  void _drawHead(Canvas canvas, double t) {
    // head
    canvas.drawCircle(
      const Offset(14, 15),
      9.5,
      Paint()
        ..color = _bodyFill
        ..style = PaintingStyle.fill,
    );
    canvas.drawCircle(
      const Offset(14, 15),
      9.5,
      Paint()
        ..color = _purple
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5,
    );

    // sparkle
    final sparkle = Path()
      ..moveTo(14, 2.5)
      ..lineTo(15.1, 5.2)
      ..lineTo(17.8, 6.3)
      ..lineTo(15.1, 7.4)
      ..lineTo(14, 10.1)
      ..lineTo(12.9, 7.4)
      ..lineTo(10.2, 6.3)
      ..lineTo(12.9, 5.2)
      ..close();
    canvas.drawPath(sparkle, Paint()..color = _sparkle);

    // eyes: left eye winks once
    var leftOpen = 1.0;
    if (t >= _winkStart && t <= _winkEnd) {
      final p = (t - _winkStart) / (_winkEnd - _winkStart);
      leftOpen = 1 - math.sin(p * math.pi);
    }
    _drawEye(canvas, const Offset(11.2, 15.2), leftOpen);
    _drawEye(canvas, const Offset(16.8, 15.2), 1.0);

    // smile
    final smile = Path()
      ..moveTo(12, 18.2)
      ..cubicTo(12.7, 19, 15.3, 19, 16, 18.2);
    canvas.drawPath(
      smile,
      Paint()
        ..color = _smile
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.3
        ..strokeCap = StrokeCap.round,
    );
  }

  void _drawEye(Canvas canvas, Offset c, double open) {
    if (open < 0.2) {
      final closed = Path()
        ..moveTo(c.dx - 1.5, c.dy)
        ..quadraticBezierTo(c.dx, c.dy + 1.3, c.dx + 1.5, c.dy);
      canvas.drawPath(
        closed,
        Paint()
          ..color = _eye
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2
          ..strokeCap = StrokeCap.round,
      );
    } else {
      canvas.drawOval(
        Rect.fromCenter(center: c, width: 2.7, height: 2.7 * open),
        Paint()..color = _eye,
      );
    }
  }

  @override
  bool shouldRepaint(covariant MascotPainter oldDelegate) =>
      oldDelegate.unit != unit || oldDelegate.controller != controller;
}