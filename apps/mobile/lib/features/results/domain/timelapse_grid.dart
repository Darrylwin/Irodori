import 'dart:typed_data';

/// The grid of a game after a given number of drawing steps.
final class TimelapseGrid {
  TimelapseGrid(this.steps, int size) : _cells = Uint8List(size);

  /// Color by cell index, one entry per drawing event, in order.
  final List<Map<int, int>> steps;

  Uint8List _cells;
  int _applied = 0;

  /// A new list each time the content changes, so that painters can compare.
  Uint8List at(int count) {
    final target = count.clamp(0, steps.length);
    if (target == _applied) {
      return _cells;
    }
    final forward = target > _applied;
    final next = forward
        ? Uint8List.fromList(_cells)
        : Uint8List(_cells.length);
    for (var i = forward ? _applied : 0; i < target; i++) {
      for (final cell in steps[i].entries) {
        if (cell.key < next.length) {
          next[cell.key] = cell.value;
        }
      }
    }
    _applied = target;
    return _cells = next;
  }
}
