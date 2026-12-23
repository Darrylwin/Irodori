import 'dart:math';

import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:irodori/features/game/presentation/grid_viewport.dart';
import 'package:material_ui/material_ui.dart';

const Color _empty = Color(0xFFEFE7DA);
const Color _line = Color(0xFFE3D9C7);
const Color _ink = Color(0xFF1F1B16);
const double _minNumberCell = 12;

/// Draws the visible cells only.
class GridPainter extends CustomPainter {
  GridPainter({
    required this.puzzle,
    required this.viewport,
    required this.controller,
    required this.cursorColors,
  }) : super(repaint: controller);

  final Puzzle puzzle;
  final GridViewport viewport;
  final GridController controller;
  final Map<String, Color> cursorColors;

  @override
  void paint(Canvas canvas, Size size) {
    final cells = controller.cells;
    if (cells.length != puzzle.target.length) {
      return;
    }
    final side = viewport.cell;
    final origin = viewport.origin;
    final colors = <int, Color>{
      for (final color in puzzle.palette)
        color.number: Color(0xFF000000 | color.rgb),
    };
    final numbers = <(int, bool), TextPainter>{};
    final fill = Paint();
    final border = Paint()
      ..style = PaintingStyle.stroke
      ..color = _line;

    final firstX = max(0, (-origin.dx / side).floor());
    final firstY = max(0, (-origin.dy / side).floor());
    final endX = min(puzzle.width, ((size.width - origin.dx) / side).ceil());
    final endY = min(puzzle.height, ((size.height - origin.dy) / side).ceil());

    for (var y = firstY; y < endY; y++) {
      for (var x = firstX; x < endX; x++) {
        final index = y * puzzle.width + x;
        final target = puzzle.target[index];
        if (target == 0) {
          continue;
        }
        final rect = _rect(x, y);
        final color = colors[cells[index]] ?? _empty;
        canvas
          ..drawRect(rect, fill..color = color)
          ..drawRect(rect, border);
        if (side < _minNumberCell || cells[index] == target) {
          continue;
        }
        final dark = color.computeLuminance() < 0.3;
        final number = numbers.putIfAbsent(
          (target, dark),
          () => TextPainter(
            text: TextSpan(
              text: '$target',
              style: TextStyle(
                color: dark ? Colors.white : _ink,
                fontSize: side * 0.45,
              ),
            ),
            textDirection: TextDirection.ltr,
          )..layout(),
        );
        number.paint(
          canvas,
          rect.center - Offset(number.width / 2, number.height / 2),
        );
      }
    }
    for (final number in numbers.values) {
      number.dispose();
    }
    for (final cursor in controller.cursors.entries) {
      final x = cursor.value % puzzle.width;
      final y = cursor.value ~/ puzzle.width;
      canvas.drawRect(
        _rect(x, y).inflate(2),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3
          ..color = cursorColors[cursor.key] ?? _ink,
      );
    }
  }

  Rect _rect(int x, int y) {
    final side = viewport.cell;
    return Rect.fromLTWH(
      viewport.origin.dx + x * side,
      viewport.origin.dy + y * side,
      side,
      side,
    );
  }

  @override
  bool shouldRepaint(GridPainter oldDelegate) =>
      oldDelegate.viewport != viewport ||
      oldDelegate.puzzle != puzzle ||
      oldDelegate.cursorColors != cursorColors;
}
