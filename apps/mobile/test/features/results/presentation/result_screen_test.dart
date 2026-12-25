import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/results/presentation/result_screen.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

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
  testWidgets('shows the result on a small screen with large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final rooms = MockRoomsRepository();
    when(() => rooms.result('r1')).thenAnswer(
      (_) async => const RoomResult(
        status: RoomStatus.completed,
        puzzleId: 'p1',
        grid: <int>[1, 1, 1, 1],
        correctCells: 4,
        paintableCells: 4,
        stats: <PlayerStats>[
          PlayerStats(
            participantId: 'm1',
            displayName: 'Maya',
            colorSlot: 0,
            isBot: false,
            cellsPainted: 4,
          ),
        ],
      ),
    );

    await tester.pumpWidget(
      MultiRepositoryProvider(
        providers: [
          RepositoryProvider<RoomsRepository>.value(value: rooms),
          RepositoryProvider<CatalogRepository>.value(value: _Catalog()),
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
          home: const ResultScreen(roomId: 'r1'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Bravo !'), findsOneWidget);
    expect(find.text('4 cases sur 4 sont justes.'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Maya'), 200);
    expect(tester.takeException(), isNull);
  });
}
