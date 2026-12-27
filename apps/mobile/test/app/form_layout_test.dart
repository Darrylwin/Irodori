import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/startup/startup_screen.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/results/presentation/timelapse_screen.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/invite_screen.dart';
import 'package:irodori/features/rooms/presentation/join_screen.dart';
import 'package:irodori/features/session/presentation/login_screen.dart';
import 'package:irodori/features/session/presentation/register_screen.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/welcome_screen.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../support/fake_repositories.dart';
import '../support/fake_session_repository.dart';

const double _width = 360;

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

MockRoomsRepository _rooms() {
  final rooms = MockRoomsRepository();
  when(() => rooms.previewInvite('abc')).thenAnswer(
    (_) async => const InvitePreview(
      puzzleTitle: 'Cœur simple',
      memberCount: 5,
      maxPlayers: 5,
      status: RoomStatus.active,
    ),
  );
  when(() => rooms.result('r1')).thenAnswer(
    (_) async => const RoomResult(
      status: RoomStatus.completed,
      puzzleId: 'p1',
      grid: <int>[1, 1, 1, 1],
      correctCells: 4,
      paintableCells: 4,
    ),
  );
  when(() => rooms.timelapse('r1')).thenAnswer(
    (_) async => <Map<int, int>>[
      <int, int>{0: 1},
    ],
  );
  return rooms;
}

Future<void> _pump(
  WidgetTester tester,
  Widget screen, {
  double height = 900,
  Locale locale = const Locale('fr'),
  Brightness brightness = Brightness.light,
  double textScale = 1,
  AppFailure? sessionFailure,
}) async {
  tester.view.physicalSize = Size(_width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MultiRepositoryProvider(
      providers: [
        RepositoryProvider<RoomsRepository>.value(value: _rooms()),
        RepositoryProvider<CatalogRepository>.value(value: _Catalog()),
      ],
      child: BlocProvider<SessionBloc>(
        lazy: false,
        create: (_) =>
            SessionBloc(FakeSessionRepository(failure: sessionFailure))
              ..add(const SessionStarted()),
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
    ),
  );
  await tester.pumpAndSettle();
}

Widget _invite() => InviteScreen(
  token: 'abc',
  needsName: true,
  onJoined: (_) async {},
  onClose: () {},
);

void _expectEdges(WidgetTester tester, Finder finder) {
  final rect = tester.getRect(finder);
  expect(rect.left, Spacing.page);
  expect(rect.right, _width - Spacing.page);
}

void main() {
  final forms = <String, Widget>{
    'welcome': const WelcomeScreen(),
    'login': const LoginScreen(),
    'register': const RegisterScreen(),
    'join': const JoinScreen(),
    'invite': _invite(),
  };

  for (final entry in forms.entries) {
    testWidgets('aligns the main action of ${entry.key}', (tester) async {
      await _pump(tester, entry.value);

      _expectEdges(tester, find.byType(FilledButton));
    });
  }

  for (final name in <String>['welcome', 'login', 'register']) {
    testWidgets('keeps the same gap between the actions of $name', (
      tester,
    ) async {
      await _pump(tester, forms[name]!);

      expect(
        tester.getTopLeft(find.byType(TextButton)).dy -
            tester.getBottomLeft(find.byType(FilledButton)).dy,
        Spacing.s,
      );
    });
  }

  testWidgets('aligns the timelapse controls', (tester) async {
    await _pump(tester, const TimelapseScreen(roomId: 'r1'));

    _expectEdges(tester, find.byType(Slider));
  });

  final screens = <String, Widget>{
    ...forms,
    'timelapse': const TimelapseScreen(roomId: 'r1'),
    'startup': const StartupScreen(),
  };
  for (final entry in screens.entries) {
    for (final language in <String>['fr', 'en']) {
      for (final brightness in Brightness.values) {
        testWidgets(
          '${entry.key} fits large text ($language, ${brightness.name})',
          (tester) async {
            await _pump(
              tester,
              entry.value,
              height: 640,
              locale: Locale(language),
              brightness: brightness,
              textScale: 2,
              sessionFailure: entry.key == 'startup'
                  ? const AppFailure(ErrorCode.network)
                  : null,
            );

            expect(tester.takeException(), isNull);
          },
        );
      }
    }
  }
}
