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

  double get _fitCell => min(size.width / columns, size.height / rows);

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
    final nextCell = _boundedCell(cell * factor, _fitCell);
    return _placed(
      size,
      nextCell,
      focal - (previousFocal - origin) * (nextCell / cell),
    );
  }

  /// The view changed size, for example when a player joins. A zoomed grid
  /// keeps its zoom and the point at the center of the view.
  GridViewport resized(Size next) {
    final fitted = GridViewport.fit(next, columns, rows);
    if (cell <= _fitCell) {
      return fitted;
    }
    final nextCell = _boundedCell(cell, fitted.cell);
    final center = next.center(Offset.zero);
    return _placed(
      next,
      nextCell,
      center - (size.center(Offset.zero) - origin) * (nextCell / cell),
    );
  }

  static double _boundedCell(double wanted, double fitCell) {
    // Kept apart: inside `clamp`, `max` would be inferred as `num`.
    final largestCell = max(fitCell, _maxCellSize);
    return wanted.clamp(fitCell, largestCell);
  }

  GridViewport _placed(Size view, double side, Offset wanted) {
    return GridViewport._(
      columns: columns,
      rows: rows,
      size: view,
      cell: side,
      origin: Offset(
        _bounded(wanted.dx, view.width, side * columns),
        _bounded(wanted.dy, view.height, side * rows),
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
