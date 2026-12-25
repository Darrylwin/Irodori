import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/results/domain/timelapse_grid.dart';

void main() {
  test('moves forward and backward through the steps', () {
    final grid = TimelapseGrid(<Map<int, int>>[
      <int, int>{0: 1},
      <int, int>{1: 2},
      <int, int>{0: 0},
    ], 2);

    expect(grid.at(2), <int>[1, 2]);
    expect(grid.at(3), <int>[0, 2]);
    expect(grid.at(1), <int>[1, 0]);
  });
}
