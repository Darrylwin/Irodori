import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/invite_screen.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../../../support/fake_repositories.dart';

Future<void> _pump(WidgetTester tester, MockRoomsRepository rooms) async {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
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
        home: InviteScreen(
          token: 'abc',
          needsName: true,
          onJoined: (_) async {},
          onClose: () {},
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows the invite on a small screen with large text', (
    tester,
  ) async {
    final rooms = MockRoomsRepository();
    when(() => rooms.previewInvite('abc')).thenAnswer(
      (_) async => const InvitePreview(
        puzzleTitle: 'Cœur simple',
        memberCount: 5,
        maxPlayers: 5,
        status: RoomStatus.active,
      ),
    );

    await _pump(tester, rooms);

    expect(find.text('La salle est complète.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('offers no retry for a dead link', (tester) async {
    final rooms = MockRoomsRepository();
    when(
      () => rooms.previewInvite('abc'),
    ).thenAnswer((_) async => throw const AppFailure(ErrorCode.inviteInvalid));

    await _pump(tester, rooms);

    expect(
      find.text("Ce lien d'invitation n'est plus valable."),
      findsOneWidget,
    );
    expect(find.text('Réessayer'), findsNothing);
  });
}
