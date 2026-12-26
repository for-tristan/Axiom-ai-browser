import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'theme.dart';

enum MascotMood { idle, welcome, thinking }

class AxiomMascot extends StatefulWidget {
  const AxiomMascot({super.key, this.size = 34, this.mood = MascotMood.idle,
      this.animate = true});
  final double size;
  final MascotMood mood;

  /// False for icon-sized uses, so idle screens do not repaint forever.
  final bool animate;

  @override
  State<AxiomMascot> createState() => _AxiomMascotState();
}

class _AxiomMascotState extends State<AxiomMascot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(seconds: 3));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    widget.animate && !MediaQuery.of(context).disableAnimations
        ? _c.repeat()
        : _c.stop();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Axiom assistant',
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, __) => CustomPaint(
            size: Size.square(widget.size),
            painter: _MascotPainter(_c.value, widget.mood),
          ),
        ),
      );
}

class _MascotPainter extends CustomPainter {
  _MascotPainter(this.t, this.mood);
  final double t;
  final MascotMood mood;

  @override
  void paint(Canvas canvas, Size size) {
    final u = size.width / 100;
    final wave = math.sin(t * 2 * math.pi);
    canvas.translate(0, wave * 2 * u);
    Paint line(Color color, double width) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = width * u;
    final center = Offset(50 * u, 57 * u);
    canvas.drawCircle(center, 38 * u, Paint()..color = BColors.surface);
    canvas.drawCircle(center, 38 * u, line(BColors.primary, 8));

    // Four-point star sitting on top of the ring.
    final r = (17 + wave) * u;
    final c = Offset(50 * u, 18 * u);
    final star = Path()
      ..moveTo(c.dx, c.dy - r)
      ..quadraticBezierTo(c.dx, c.dy, c.dx + r, c.dy)
      ..quadraticBezierTo(c.dx, c.dy, c.dx, c.dy + r)
      ..quadraticBezierTo(c.dx, c.dy, c.dx - r, c.dy)
      ..quadraticBezierTo(c.dx, c.dy, c.dx, c.dy - r);
    canvas.drawPath(star, Paint()..color = BColors.primary90);

    final shift =
        mood == MascotMood.thinking ? math.sin(t * 6 * math.pi) * 5 : 0.0;
    final eye = Paint()..color = BColors.onSurface;
    for (final x in [36.0 + shift, 64.0 + shift]) {
      canvas.drawOval(
          Rect.fromCenter(
              center: Offset(x * u, 55 * u),
              width: 13 * u,
              height: (t > 0.94 ? 3 : 13) * u),
          eye);
    }
    canvas.drawArc(
        Rect.fromCenter(center: Offset(50 * u, 66 * u), width: 24 * u, height: 16 * u),
        math.pi * 0.15,
        math.pi * 0.7,
        false,
        line(BColors.primary90, 7));
  }

  @override
  bool shouldRepaint(_MascotPainter old) => old.t != t || old.mood != mood;
}
