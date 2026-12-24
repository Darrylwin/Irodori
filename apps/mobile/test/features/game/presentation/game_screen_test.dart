import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/application/game_session.dart';
import 'package:irodori/features/game/application/game_session_factory.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/game/presentation/game_screen.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../../../support/fake_realtime_client.dart';
import '../../../support/fake_repositories.dart';

const Puzzle _puzzle = Puzzle(
  id: 'p1',
  title: 'Cœur simple',
  difficulty: 1,
  width: 2,
  height: 2,
  paintableCells: 4,
  palette: <PaletteColor>[PaletteColor(number: 1, rgb: 0xC8401F)],
  target: <int>[1, 1, 1, 1],
);

final class _Catalog implements CatalogRepository {
  @override
  Future<List<Puzzle>> puzzles() async => const <Puzzle>[_puzzle];

  @override
  Future<Puzzle> puzzle(String id) async => _puzzle;
}

void main() {
  testWidgets('shows the game on a small screen with large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final rooms = emptyRoomsRepository();
    when(() => rooms.rejoin('r1')).thenAnswer(
      (_) async => const JoinedRoom(
        participantId: 'me',
        room: Room(
          id: 'r1',
          code: 'AB3D9Z',
          status: RoomStatus.active,
          puzzleId: 'p1',
          maxPlayers: 5,
          correctCells: 0,
          paintableCells: 4,
          members: <Participant>[],
        ),
      ),
    );
    final client = FakeRealtimeClient();

    await tester.pumpWidget(
      MultiRepositoryProvider(
        providers: [
          RepositoryProvider<RoomsRepository>.value(value: rooms),
          RepositoryProvider<CatalogRepository>.value(value: _Catalog()),
          RepositoryProvider<GameSessionFactory>.value(
            value: (roomId, target) =>
                GameSession(client: client, roomId: roomId, target: target),
          ),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('fr'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(2)),
            child: child ?? const SizedBox.shrink(),
          ),
          home: const GameScreen(roomId: 'r1'),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
    client.push(const SocketConnected());
    await tester.pump();
    await tester.pump();

    expect(find.text('Salle AB3D9Z'), findsOneWidget);
    expect(find.text('Connecté'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
