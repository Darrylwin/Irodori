import 'dart:math';

import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:irodori/features/game/presentation/grid_viewport.dart';
import 'package:irodori/shared/design/game_colors.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

const double _minNumberCell = 12;

/// Draws the visible cells only.
class GridPainter extends CustomPainter {
  GridPainter({
    required this.puzzle,
    required this.viewport,
    required this.controller,
    required this.cursorColors,
    required this.colors,
  }) : super(repaint: controller);

  final Puzzle puzzle;
  final GridViewport viewport;
  final GridController controller;
  final Map<String, Color> cursorColors;
  final IrodoriColors colors;

  @override
  void paint(Canvas canvas, Size size) {
    final cells = controller.cells;
    if (cells.length != puzzle.target.length) {
      return;
    }
    final side = viewport.cell;
    final origin = viewport.origin;
    final palette = <int, Color>{
      for (final color in puzzle.palette)
        color.number: Color(0xFF000000 | color.rgb),
    };
    final numbers = <(int, Color), TextPainter>{};
    final fill = Paint();
    final border = Paint()
      ..style = PaintingStyle.stroke
      ..color = colors.border;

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
        final color = palette[cells[index]] ?? colors.emptyCell;
        canvas
          ..drawRect(rect, fill..color = color)
          ..drawRect(rect, border);
        if (side < _minNumberCell || cells[index] == target) {
          continue;
        }
        final ink = readableOn(color);
        final number = numbers.putIfAbsent(
          (target, ink),
          () => TextPainter(
            text: TextSpan(
              text: '$target',
              style: TextStyle(color: ink, fontSize: side * 0.45),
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
          ..color = cursorColors[cursor.key] ?? colors.ink,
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
      oldDelegate.colors != colors ||
      oldDelegate.cursorColors != cursorColors;
}
