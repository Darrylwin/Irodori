import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/catalog/presentation/puzzle_card.dart';
import 'package:irodori/features/catalog/presentation/puzzles_screen.dart';
import 'package:irodori/features/game/application/game_session.dart';
import 'package:irodori/features/game/application/game_session_factory.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/game/presentation/game_screen.dart';
import 'package:irodori/features/game/presentation/palette_bar.dart';
import 'package:irodori/features/results/presentation/result_screen.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/room_panel.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../support/fake_realtime_client.dart';
import '../support/fake_repositories.dart';

const double _width = 360;
const double _left = Spacing.page;
const double _right = _width - Spacing.page;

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

const JoinedRoom _joined = JoinedRoom(
  participantId: 'm1',
  room: Room(
    id: 'r1',
    code: 'AB3D9Z',
    status: RoomStatus.active,
    puzzleId: 'p1',
    maxPlayers: 5,
    correctCells: 0,
    paintableCells: 4,
    members: <Participant>[
      Participant(
        id: 'm1',
        displayName: 'Maya',
        colorSlot: 0,
        isBot: false,
        isHost: true,
      ),
      Participant(
        id: 'b1',
        displayName: 'Bot Irodori',
        colorSlot: 1,
        isBot: true,
        isHost: false,
      ),
    ],
  ),
);

final class _Catalog implements CatalogRepository {
  @override
  Future<List<Puzzle>> puzzles() async => const <Puzzle>[_puzzle];

  @override
  Future<Puzzle> puzzle(String id) async => _puzzle;
}

MockRoomsRepository _rooms() {
  final rooms = MockRoomsRepository();
  when(() => rooms.rejoin('r1')).thenAnswer((_) async => _joined);
  when(() => rooms.invites('r1')).thenAnswer(
    (_) async => <Invite>[
      Invite(id: 'i1', expiresAt: DateTime.utc(2100), useCount: 1),
    ],
  );
  when(() => rooms.result('r1')).thenAnswer(
    (_) async => const RoomResult(
      status: RoomStatus.completed,
      puzzleId: 'p1',
      grid: <int>[1, 1, 1, 1],
      correctCells: 4,
      paintableCells: 4,
      journalAvailable: true,
      stats: <PlayerStats>[
        PlayerStats(
          participantId: 'm1',
          displayName: 'Maya',
          colorSlot: 0,
          isBot: false,
          cellsPainted: 3,
        ),
        PlayerStats(
          participantId: 'b1',
          displayName: 'Bot Irodori',
          colorSlot: 1,
          isBot: true,
          cellsPainted: 1,
        ),
      ],
    ),
  );
  return rooms;
}

Future<void> _pump(
  WidgetTester tester,
  Widget screen, {
  FakeRealtimeClient? client,
  double height = 900,
  Locale locale = const Locale('fr'),
  Brightness brightness = Brightness.light,
  double textScale = 1,
}) async {
  tester.view.physicalSize = Size(_width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final realtime = client ?? FakeRealtimeClient();
  await tester.pumpWidget(
    MultiRepositoryProvider(
      providers: [
        RepositoryProvider<RoomsRepository>.value(value: _rooms()),
        RepositoryProvider<CatalogRepository>.value(value: _Catalog()),
        RepositoryProvider<GameSessionFactory>.value(
          value: (roomId, target) =>
              GameSession(client: realtime, roomId: roomId, target: target),
        ),
      ],
      child: MaterialApp(
        theme: brightness == Brightness.light
            ? AppTheme.light()
            : AppTheme.dark(),
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(textScale)),
          child: child ?? const SizedBox.shrink(),
        ),
        home: screen,
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
}

/// Connects the game and lets the join complete.
Future<void> _connect(WidgetTester tester, FakeRealtimeClient client) async {
  client.push(const SocketConnected());
  await tester.pump();
  await tester.pump();
}

Future<void> _unmount(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pump();
}

void _expectEdges(WidgetTester tester, Finder finder) {
  final rect = tester.getRect(finder);
  expect(rect.left, _left);
  expect(rect.right, _right);
}

void _expectCardEdges(WidgetTester tester) {
  final cards = find.byType(Card);
  expect(cards, findsAtLeastNWidgets(1));
  for (var i = 0; i < cards.evaluate().length; i++) {
    _expectEdges(
      tester,
      find.descendant(of: cards.at(i), matching: find.byType(Material)).first,
    );
  }
}

void main() {
  testWidgets('aligns the room panel on the page margin', (tester) async {
    await _pump(tester, const Scaffold(body: RoomPanel(roomId: 'r1')));
    await tester.pumpAndSettle();

    _expectCardEdges(tester);
    _expectEdges(tester, find.byType(FilledButton));
    _expectEdges(tester, find.byType(OutlinedButton));
    expect(tester.getTopRight(find.byIcon(Icons.close)).dx, _right);
  });

  testWidgets('keeps the result actions visible at the bottom', (tester) async {
    await _pump(tester, const ResultScreen(roomId: 'r1'), height: 640);
    await tester.pumpAndSettle();

    _expectCardEdges(tester);
    _expectEdges(tester, find.byType(OutlinedButton));
    _expectEdges(tester, find.byType(FilledButton));
    expect(
      tester.getBottomLeft(find.byType(FilledButton)).dy,
      640 - Spacing.page,
    );
  });

  testWidgets('aligns the puzzles and their action', (tester) async {
    await _pump(tester, const PuzzlesScreen());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cœur simple'));
    await tester.pumpAndSettle();

    expect(tester.getTopLeft(find.byType(PuzzleCard)).dx, _left);
    _expectEdges(tester, find.byType(FilledButton));
  });

  testWidgets('shows a refusal above the palette', (tester) async {
    final client = FakeRealtimeClient();
    await _pump(tester, const GameScreen(roomId: 'r1'), client: client);
    await _connect(tester, client);
    client.commandFailure = const AppFailure(ErrorCode.nothingToUndo);

    await tester.tap(find.text('Annuler'));
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.text('Rien à annuler.'), findsOneWidget);
    expect(
      tester.getBottomLeft(find.byType(SnackBar)).dy,
      lessThanOrEqualTo(tester.getTopLeft(find.byType(PaletteBar)).dy),
    );
    await _unmount(tester);
  });

  const screens = <String, Widget>{
    'room panel': Scaffold(body: RoomPanel(roomId: 'r1')),
    'result': ResultScreen(roomId: 'r1'),
    'puzzles': PuzzlesScreen(),
    'game': GameScreen(roomId: 'r1'),
  };
  for (final entry in screens.entries) {
    for (final language in <String>['fr', 'en']) {
      for (final brightness in Brightness.values) {
        testWidgets(
          '${entry.key} fits large text ($language, ${brightness.name})',
          (tester) async {
            final client = FakeRealtimeClient();
            await _pump(
              tester,
              entry.value,
              client: client,
              height: 640,
              locale: Locale(language),
              brightness: brightness,
              textScale: 2,
            );
            if (entry.value is GameScreen) {
              await _connect(tester, client);
              // The longest label of the link state.
              client.push(const SocketDisconnected(byServer: false));
              await tester.pump();
              await tester.pump();
            } else {
              await tester.pumpAndSettle();
              await tester.drag(
                find.byType(Scrollable).first,
                const Offset(0, -2000),
              );
              await tester.pumpAndSettle();
            }

            expect(tester.takeException(), isNull);
            await _unmount(tester);
          },
        );
      }
    }
  }
}
