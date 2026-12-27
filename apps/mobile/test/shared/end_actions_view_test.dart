import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/shared/design/page_layout.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

Future<void> _pump(WidgetTester tester, {required double contentHeight}) {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  return tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: EndActionsView(
          padding: const EdgeInsets.all(Spacing.page),
          action: OutlinedButton(onPressed: () {}, child: const Text('Leave')),
          destructive: TextButton(onPressed: () {}, child: const Text('End')),
          children: <Widget>[SizedBox(height: contentHeight)],
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('keeps the actions at the bottom of a short page', (
    tester,
  ) async {
    await _pump(tester, contentHeight: 100);

    expect(
      tester.getBottomLeft(find.byType(TextButton)).dy,
      640 - Spacing.page,
    );
  });

  testWidgets('lets the actions scroll after a long page', (tester) async {
    await _pump(tester, contentHeight: 1000);

    await tester.scrollUntilVisible(find.text('End'), 200);
    await tester.drag(find.byType(CustomScrollView), const Offset(0, -500));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(
      tester.getBottomLeft(find.byType(TextButton)).dy,
      640 - Spacing.page,
    );
  });
}
