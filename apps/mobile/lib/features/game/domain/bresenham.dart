/// Cells crossed between two finger positions, both ends included.
List<(int, int)> cellsBetween((int, int) from, (int, int) to) {
  var (x, y) = from;
  final (endX, endY) = to;
  final dx = (endX - x).abs();
  final dy = -(endY - y).abs();
  final stepX = x < endX ? 1 : -1;
  final stepY = y < endY ? 1 : -1;
  var error = dx + dy;
  final cells = <(int, int)>[(x, y)];
  while (x != endX || y != endY) {
    final doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubled <= dx) {
      error += dx;
      y += stepY;
    }
    cells.add((x, y));
  }
  return cells;
}
