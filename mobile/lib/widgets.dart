import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'data.dart';
import 'kit/ui.dart';

/// Eighty boxes, one per hour. Each column is an eight-hour day, so ten full columns are the month's goal.
class PunchCard extends StatelessWidget {
  const PunchCard({super.key, required this.hours, this.goal = 80});
  final num hours, goal;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(child: AspectRatio(aspectRatio: goal / 8 / 8 * 1.45, child: CustomPaint(painter: _Punch(hours.toDouble(), goal.toInt()))));
}

class _Punch extends CustomPainter {
  _Punch(this.hours, this.goal);
  final double hours;
  final int goal;
  @override
  void paint(Canvas canvas, Size size) {
    final cols = (goal / 8).ceil(), w = size.width / cols, h = size.height / 8, gap = w * .11;
    final off = Paint()..color = Colors.white, edge = Paint()
      ..color = const Color(0xFFA9BAD6)
      ..style = PaintingStyle.stroke, on = Paint()..color = sun;
    for (var i = 0; i < goal; i++) {
      final r = Rect.fromLTWH(i ~/ 8 * w + gap / 2, i % 8 * h + gap / 2, w - gap, h - gap), part = (hours - i).clamp(0, 1).toDouble(), round = RRect.fromRectAndRadius(r, const Radius.circular(3));
      canvas.drawRRect(round, off);
      if (part > 0) {
        canvas.save();
        canvas.clipRRect(round);
        canvas.drawRect(Rect.fromLTWH(r.left, r.top, r.width * part, r.height), on);
        canvas.restore();
      }
      canvas.drawRRect(round, edge);
    }
  }

  @override
  bool shouldRepaint(_Punch old) => old.hours != hours || old.goal != goal;
}

/// A page that needs the member's record.
class MemberPage extends ConsumerWidget {
  const MemberPage(this.title, this.content, {super.key});
  final String title;
  final List<Widget> Function(Member) content;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(appBar: AppBar(title: Text(title)), body: Loaded(ref.watch(memberProvider), retry: () => ref.invalidate(memberProvider), builder: (m) => PageBody(onRefresh: ref.read(memberProvider.notifier).reload, children: content(m))));
}
