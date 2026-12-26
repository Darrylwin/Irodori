import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/join_screen.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';

import '../../../support/fake_repositories.dart';

void main() {
  testWidgets('uppercases the code and explains a wrong one', (tester) async {
    final rooms = MockRoomsRepository();
    when(() => rooms.joinByCode('AB3D9Z'))
        .thenAnswer((_) async => throw const AppFailure(ErrorCode.codeInvalid));
    await tester.pumpWidget(
      RepositoryProvider<RoomsRepository>.value(
        value: rooms,
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('fr'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const JoinScreen(),
        ),
      ),
    );

    FilledButton button() =>
        tester.widget<FilledButton>(find.byType(FilledButton));
    await tester.enterText(find.byType(TextField), 'ab3');
    await tester.pump();
    expect(button().onPressed, isNull);

    await tester.enterText(find.byType(TextField), 'ab3d9z');
    await tester.pump();
    await tester.ensureVisible(find.byType(FilledButton));
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(find.text('AB3D9Z'), findsOneWidget);
    expect(find.text("Ce code de salle n'existe pas."), findsOneWidget);
  });
}
