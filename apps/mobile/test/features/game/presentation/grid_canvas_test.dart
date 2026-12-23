import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/presentation/grid_canvas.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:material_ui/material_ui.dart';

final Puzzle _puzzle = Puzzle(
  id: 'p1',
  title: 'Test',
  difficulty: 1,
  width: 8,
  height: 8,
  paintableCells: 64,
  palette: const <PaletteColor>[PaletteColor(number: 1, rgb: 0xC8401F)],
  target: List<int>.filled(64, 1),
);

Future<List<(int, int)>> _pump(WidgetTester tester) async {
  final painted = <(int, int)>[];
  final controller = GridController()..show(Uint8List(64));
  addTearDown(controller.dispose);
  await tester.pumpWidget(
    Directionality(
      textDirection: TextDirection.ltr,
      child: Center(
        child: SizedBox.square(
          dimension: 320,
          child: GridCanvas(
            puzzle: _puzzle,
            controller: controller,
            onStrokeStart: () {},
            onCell: (x, y) => painted.add((x, y)),
            onStrokeEnd: () {},
          ),
        ),
      ),
    ),
  );
  return painted;
}

void main() {
  testWidgets('one finger paints every crossed cell', (tester) async {
    final painted = await _pump(tester);
    final corner = tester.getTopLeft(find.byType(GridCanvas));

    final finger = await tester.startGesture(corner + const Offset(20, 20));
    await finger.moveTo(corner + const Offset(140, 20));
    await finger.up();

    expect(painted, <(int, int)>[(0, 0), (1, 0), (2, 0), (3, 0)]);
  });

  testWidgets('two fingers do not paint', (tester) async {
    final painted = await _pump(tester);
    final center = tester.getCenter(find.byType(GridCanvas));

    final first = await tester.startGesture(center - const Offset(40, 0));
    final second = await tester.startGesture(center + const Offset(40, 0));
    await first.moveBy(const Offset(-40, 0));
    await second.moveBy(const Offset(40, 0));
    await first.up();
    await second.up();

    expect(painted, isEmpty);
  });
}
