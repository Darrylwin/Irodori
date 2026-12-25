import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/room_panel.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../../../support/fake_repositories.dart';

void main() {
  testWidgets('shows the host panel on a small screen with large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final rooms = MockRoomsRepository();
    when(() => rooms.rejoin('r1')).thenAnswer(
      (_) async => const JoinedRoom(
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
          ],
        ),
      ),
    );
    when(() => rooms.invites('r1')).thenAnswer((_) async => <Invite>[]);

    await tester.pumpWidget(
      RepositoryProvider<RoomsRepository>.value(
        value: rooms,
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
          home: const Scaffold(body: RoomPanel(roomId: 'r1')),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Administrer la salle'), findsOneWidget);
    expect(find.text('AB3D9Z'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Terminer la salle'), 200);
    expect(tester.takeException(), isNull);
  });
}
