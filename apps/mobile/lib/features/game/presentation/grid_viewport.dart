import 'dart:math';
import 'dart:ui';

const double _maxCellSize = 56;

/// Where the grid sits in the view: zoom and pan.
final class GridViewport {
  const GridViewport._({
    required this.columns,
    required this.rows,
    required this.size,
    required this.cell,
    required this.origin,
  });

  factory GridViewport.fit(Size size, int columns, int rows) {
    final cell = min(size.width / columns, size.height / rows);
    return GridViewport._(
      columns: columns,
      rows: rows,
      size: size,
      cell: cell,
      origin: Offset(
        (size.width - cell * columns) / 2,
        (size.height - cell * rows) / 2,
      ),
    );
  }

  final int columns;
  final int rows;
  final Size size;

  /// Side of one cell on screen.
  final double cell;

  /// Top left corner of the grid on screen.
  final Offset origin;

  /// May be outside the grid.
  (int, int) cellAt(Offset position) {
    final local = position - origin;
    return ((local.dx / cell).floor(), (local.dy / cell).floor());
  }

  bool contains(int x, int y) => x >= 0 && y >= 0 && x < columns && y < rows;

  GridViewport transformed({
    required Offset previousFocal,
    required Offset focal,
    required double factor,
  }) {
    final fitCell = min(size.width / columns, size.height / rows);
    // Kept apart: inside `clamp`, `max` would be inferred as `num`.
    final largestCell = max(fitCell, _maxCellSize);
    final nextCell = (cell * factor).clamp(fitCell, largestCell);
    final next = focal - (previousFocal - origin) * (nextCell / cell);
    return GridViewport._(
      columns: columns,
      rows: rows,
      size: size,
      cell: nextCell,
      origin: Offset(
        _bounded(next.dx, size.width, nextCell * columns),
        _bounded(next.dy, size.height, nextCell * rows),
      ),
    );
  }

  /// Centered while it fits, otherwise never detached from an edge.
  static double _bounded(double origin, double view, double content) {
    return content <= view
        ? (view - content) / 2
        : origin.clamp(view - content, 0.0);
  }
}
