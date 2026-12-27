import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../support/fake_repositories.dart';
import '../support/fake_session_repository.dart';

const double _width = 360;
const double _left = Spacing.page;
const double _right = _width - Spacing.page;

Future<void> _pump(
  WidgetTester tester, {
  required double height,
  Locale locale = const Locale('fr'),
  Brightness brightness = Brightness.light,
  double textScale = 1,
}) async {
  tester.view.physicalSize = Size(_width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher
    ..localesTestValue = <Locale>[locale]
    ..platformBrightnessTestValue = brightness
    ..textScaleFactorTestValue = textScale;
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  final rooms = emptyRoomsRepository();
  when(() => rooms.mine(closed: false)).thenAnswer(
    (_) async => RoomPage(
      items: <RoomSummary>[
        RoomSummary(
          id: 'r1',
          status: RoomStatus.active,
          puzzleId: 'p1',
          puzzleTitle: 'Cœur simple',
          correctCells: 42,
          paintableCells: 100,
          memberCount: 0,
          createdAt: DateTime.utc(2026, 12, 26),
        ),
      ],
    ),
  );
  await tester.pumpWidget(
    App(
      dependencies: AppDependencies(
        sessionRepository: FakeSessionRepository(restored: maya),
        catalogRepository: EmptyCatalogRepository(),
        roomsRepository: rooms,
        links: const Stream<Uri>.empty(),
        gameSessionFactory: (_, _) => throw StateError('not used'),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _openTab(WidgetTester tester, IconData icon) async {
  await tester.tap(
    find
        .descendant(of: find.byType(NavigationBar), matching: find.byIcon(icon))
        .first,
  );
  await tester.pumpAndSettle();
}

/// The painted surface of each card: the card itself would include its margin.
void _expectCardEdges(WidgetTester tester) {
  final cards = find.byType(Card);
  expect(cards, findsAtLeastNWidgets(1));
  for (var i = 0; i < cards.evaluate().length; i++) {
    final surface = tester.getRect(
      find.descendant(of: cards.at(i), matching: find.byType(Material)).first,
    );
    expect(surface.left, _left);
    expect(surface.right, _right);
  }
}

void _expectEdges(WidgetTester tester, Finder finder) {
  final rect = tester.getRect(finder);
  expect(rect.left, _left);
  expect(rect.right, _right);
}

void main() {
  testWidgets('aligns the cards and the button of the home screen', (
    tester,
  ) async {
    await _pump(tester, height: 900);

    _expectCardEdges(tester);
    _expectEdges(tester, find.byType(OutlinedButton));
    expect(tester.getTopLeft(find.text('Bonjour Maya')).dx, _left);
    expect(find.text('42 % · Aucun joueur dans la salle'), findsOneWidget);
  });

  testWidgets('aligns titles, rows and buttons of the settings', (
    tester,
  ) async {
    await _pump(tester, height: 900);

    await _openTab(tester, Icons.settings);

    expect(find.byType(Card), findsNothing);
    _expectEdges(tester, find.byType(OutlinedButton));
    expect(tester.getTopLeft(find.text('Profil')).dx, _left);
    expect(tester.getTopLeft(find.text('Ton pseudo')).dx, _left);
    expect(
      tester.getTopRight(find.byIcon(Icons.chevron_right).first).dx,
      _right,
    );
  });

  for (final language in <String>['fr', 'en']) {
    for (final brightness in Brightness.values) {
      testWidgets(
        'fits the three tabs with large text ($language, ${brightness.name})',
        (tester) async {
          await _pump(
            tester,
            height: 640,
            locale: Locale(language),
            brightness: brightness,
            textScale: 2,
          );
          expect(tester.takeException(), isNull);

          await _openTab(tester, Icons.grid_view);
          expect(tester.takeException(), isNull);

          await _openTab(tester, Icons.settings);
          expect(tester.takeException(), isNull);
        },
      );
    }
  }
}
