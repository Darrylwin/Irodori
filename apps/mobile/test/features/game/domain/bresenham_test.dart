import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/game/domain/bresenham.dart';

void main() {
  test('links two positions without holes, in both directions', () {
    for (final end in <(int, int)>[(5, 2), (-3, 4), (0, -6), (0, 0)]) {
      final cells = cellsBetween((0, 0), end);
      expect(cells.first, (0, 0));
      expect(cells.last, end);
      for (var i = 1; i < cells.length; i++) {
        expect((cells[i].$1 - cells[i - 1].$1).abs(), lessThanOrEqualTo(1));
        expect((cells[i].$2 - cells[i - 1].$2).abs(), lessThanOrEqualTo(1));
      }
    }
  });
}
