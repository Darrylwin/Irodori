import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/presentation/grid_canvas.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:material_ui/material_ui.dart';

const Puzzle _puzzle = Puzzle(
  id: 'p1',
  title: 'Test',
  difficulty: 1,
  width: 2,
  height: 2,
  paintableCells: 3,
  palette: <PaletteColor>[PaletteColor(number: 1, rgb: 0xC8401F)],
  target: <int>[1, 1, 0, 1],
);

void main() {
  testWidgets('a screen reader reads and paints the cells', (tester) async {
    final semantics = tester.ensureSemantics();
    final painted = <(int, int)>[];
    final controller = GridController()..show(Uint8List(4));
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      Directionality(
        textDirection: TextDirection.ltr,
        child: Center(
          child: SizedBox.square(
            dimension: 200,
            child: GridCanvas(
              puzzle: _puzzle,
              controller: controller,
              describeCell: (x, y, target, value) => '$x,$y:$value',
              onStrokeStart: () {},
              onCell: (x, y) => painted.add((x, y)),
              onStrokeEnd: () {},
            ),
          ),
        ),
      ),
    );

    tester.semantics.tap(find.semantics.byLabel('1,0:0'));
    controller.show(Uint8List.fromList(<int>[0, 1, 0, 0]));
    await tester.pump();

    expect(painted, <(int, int)>[(1, 0)]);
    expect(find.semantics.byLabel('1,0:1'), findsOne);
    expect(find.semantics.byLabel('0,1:0'), findsNothing);
    semantics.dispose();
  });
}
