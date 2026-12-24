import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../../../support/fake_repositories.dart';
import '../../../support/fake_session_repository.dart';

const Puzzle _heart = Puzzle(
  id: 'p1',
  title: 'Cœur simple',
  difficulty: 1,
  width: 2,
  height: 2,
  paintableCells: 3,
  palette: <PaletteColor>[PaletteColor(number: 1, rgb: 0xC8401F)],
  target: <int>[1, 1, 0, 1],
);

final class _Catalog implements CatalogRepository {
  @override
  Future<List<Puzzle>> puzzles() async => const <Puzzle>[_heart];

  @override
  Future<Puzzle> puzzle(String id) async => _heart;
}

Future<MockRoomsRepository> _openPuzzles(WidgetTester tester) async {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.localesTestValue = <Locale>[const Locale('fr')];
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  final rooms = emptyRoomsRepository();
  await tester.pumpWidget(
    App(
      dependencies: AppDependencies(
        sessionRepository: FakeSessionRepository(restored: maya),
        catalogRepository: _Catalog(),
        roomsRepository: rooms,
        links: const Stream<Uri>.empty(),
        gameSessionFactory: (_, _) => throw StateError('not used'),
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('Choisir un puzzle'));
  await tester.pumpAndSettle();
  return rooms;
}

void main() {
  testWidgets('summarizes the selection and fits large text', (tester) async {
    await _openPuzzles(tester);

    await tester.tap(find.text('Cœur simple'));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pumpAndSettle();

    expect(find.text('Cœur simple : 3 cases à colorier'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('says when a filter matches nothing', (tester) async {
    await _openPuzzles(tester);

    await tester.tap(find.text('Difficile'));
    await tester.pumpAndSettle();

    expect(find.text('Aucun puzzle dans ce filtre.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('returns home once the new room is closed', (tester) async {
    final rooms = await _openPuzzles(tester);
    when(() => rooms.create('p1')).thenAnswer(
      (_) async => const JoinedRoom(
        participantId: 'm1',
        room: Room(
          id: 'r1',
          code: 'AB3D9Z',
          status: RoomStatus.active,
          puzzleId: 'p1',
          maxPlayers: 5,
          correctCells: 0,
          paintableCells: 3,
          members: <Participant>[],
        ),
      ),
    );
    when(() => rooms.rejoin('r1'))
        .thenAnswer((_) async => throw const AppFailure(ErrorCode.network));

    await tester.tap(find.text('Cœur simple'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Créer la salle'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Fermer'));
    await tester.pumpAndSettle();

    expect(find.text('Bonjour Maya'), findsOneWidget);
  });
}
