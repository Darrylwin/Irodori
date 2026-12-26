import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_repositories.dart';
import '../support/fake_session_repository.dart';

Future<void> _openSettings(WidgetTester tester) async {
  tester.platformDispatcher.localesTestValue = <Locale>[const Locale('fr')];
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(
    App(
      dependencies: AppDependencies(
        sessionRepository: FakeSessionRepository(restored: maya),
        catalogRepository: EmptyCatalogRepository(),
        roomsRepository: emptyRoomsRepository(),
        links: const Stream<Uri>.empty(),
        gameSessionFactory: (_, _) => throw StateError('not used'),
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('Réglages'));
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('changes the language at once', (tester) async {
    await _openSettings(tester);

    await _tap(tester, find.text('Langue'));
    await _tap(tester, find.text('English'));

    expect(find.text('Profile'), findsOneWidget);
  });

  testWidgets('returns to the welcome screen after a deletion', (tester) async {
    await _openSettings(tester);

    await _tap(tester, find.text('Supprimer mon compte'));
    await _tap(tester, find.text('Supprimer mon compte').last);

    expect(find.text('Jouer en invité'), findsOneWidget);
  });
}
