import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/game/presentation/grid_viewport.dart';

void main() {
  final fitted = GridViewport.fit(const Size(320, 320), 8, 8);

  test('fits again after a resize when it was not zoomed', () {
    expect(fitted.resized(const Size(320, 280)).cell, 35);
  });

  test('keeps the zoom and the center after a resize', () {
    const middle = Offset(160, 160);
    final zoomed = fitted.transformed(
      previousFocal: middle,
      focal: middle,
      factor: 1.4,
    );

    final resized = zoomed.resized(const Size(320, 280));

    expect(resized.cell, zoomed.cell);
    expect(resized.cellAt(const Offset(161, 141)), (4, 4));
  });
}
