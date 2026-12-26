import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../support/fake_repositories.dart';
import '../support/fake_session_repository.dart';

void main() {
  testWidgets('offers to resume a game on a small screen with large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.platformDispatcher.localesTestValue = <Locale>[const Locale('fr')];
    tester.platformDispatcher.textScaleFactorTestValue = 2;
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
            memberCount: 3,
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
    await tester.scrollUntilVisible(
      find.text('Reprendre'),
      200,
      scrollable: find.byType(Scrollable).first,
    );

    expect(find.text('42 % · 3 joueurs'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
