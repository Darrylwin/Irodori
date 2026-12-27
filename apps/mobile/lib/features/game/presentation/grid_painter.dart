import 'dart:math';

import 'package:flutter/semantics.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:irodori/features/game/presentation/grid_viewport.dart';
import 'package:irodori/shared/design/game_colors.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

const double _minNumberCell = 12;

/// Says a cell aloud. [painted] is zero when the cell is empty.
typedef CellDescription = String Function(
  int x,
  int y,
  int target,
  int painted,
);

/// Draws the visible cells only, and exposes them to screen readers.
class GridPainter extends CustomPainter {
  GridPainter({
    required this.puzzle,
    required this.viewport,
    required this.controller,
    required this.cursorColors,
    required this.colors,
    this.describeCell,
    this.onCellTap,
  }) : super(repaint: controller);

  final Puzzle puzzle;
  final GridViewport viewport;
  final GridController controller;
  final Map<String, Color> cursorColors;
  final IrodoriColors colors;
  final CellDescription? describeCell;
  final void Function(int x, int y)? onCellTap;

  /// Paintable cells inside a view of the given size.
  Iterable<(int, int)> _visibleCells(Size size) sync* {
    final side = viewport.cell;
    final origin = viewport.origin;
    final firstX = max(0, (-origin.dx / side).floor());
    final firstY = max(0, (-origin.dy / side).floor());
    final endX = min(puzzle.width, ((size.width - origin.dx) / side).ceil());
    final endY = min(puzzle.height, ((size.height - origin.dy) / side).ceil());
    for (var y = firstY; y < endY; y++) {
      for (var x = firstX; x < endX; x++) {
        if (puzzle.target[y * puzzle.width + x] != 0) {
          yield (x, y);
        }
      }
    }
  }

  @override
  void paint(Canvas canvas, Size size) {
    final cells = controller.cells;
    if (cells.length != puzzle.target.length) {
      return;
    }
    final side = viewport.cell;
    final palette = <int, Color>{
      for (final color in puzzle.palette)
        color.number: Color(0xFF000000 | color.rgb),
    };
    final numbers = <(int, Color), TextPainter>{};
    final fill = Paint();
    final border = Paint()
      ..style = PaintingStyle.stroke
      ..color = colors.border;

    for (final (x, y) in _visibleCells(size)) {
      final index = y * puzzle.width + x;
      final target = puzzle.target[index];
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

  @override
  SemanticsBuilderCallback? get semanticsBuilder {
    final describe = describeCell;
    if (describe == null) {
      return null;
    }
    return (size) {
      final cells = controller.cells;
      if (cells.length != puzzle.target.length) {
        return const <CustomPainterSemantics>[];
      }
      return <CustomPainterSemantics>[
        for (final (x, y) in _visibleCells(size))
          CustomPainterSemantics(
            key: ValueKey<int>(y * puzzle.width + x),
            rect: _rect(x, y),
            properties: SemanticsProperties(
              label: describe(
                x,
                y,
                puzzle.target[y * puzzle.width + x],
                cells[y * puzzle.width + x],
              ),
              button: true,
              textDirection: TextDirection.ltr,
              onTap: () => onCellTap?.call(x, y),
            ),
          ),
      ];
    };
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

  /// The cells can change while the painter keeps the same settings.
  @override
  bool shouldRebuildSemantics(GridPainter oldDelegate) => true;
}
