import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:material_ui/material_ui.dart' show TextFormField;

import '../support/fake_repositories.dart';
import '../support/fake_session_repository.dart';

Future<void> _pumpApp(
  WidgetTester tester,
  FakeSessionRepository repository, {
  Locale locale = const Locale('fr'),
}) async {
  tester.platformDispatcher.localeTestValue = locale;
  tester.platformDispatcher.localesTestValue = <Locale>[locale];
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(
    App(
      dependencies: AppDependencies(
        sessionRepository: repository,
        catalogRepository: EmptyCatalogRepository(),
        roomsRepository: emptyRoomsRepository(),
        links: const Stream<Uri>.empty(),
        gameSessionFactory: (_, _) => throw StateError('not used'),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('takes a new guest from the welcome screen home', (tester) async {
    await _pumpApp(tester, FakeSessionRepository());

    await tester.enterText(find.byType(TextFormField), 'Maya');
    await tester.ensureVisible(find.text('Jouer en invité'));
    await tester.tap(find.text('Jouer en invité'));
    await tester.pumpAndSettle();

    expect(find.text('Bonjour Maya'), findsOneWidget);
  });

  testWidgets('shows the welcome screen in English', (tester) async {
    await _pumpApp(tester, FakeSessionRepository(), locale: const Locale('en'));

    expect(find.text('Play as guest'), findsOneWidget);
  });

  testWidgets('retries when the session cannot be restored', (tester) async {
    final repository = FakeSessionRepository(
      restored: maya,
      failure: const AppFailure(ErrorCode.network),
    );
    await _pumpAppUntilFailure(tester, repository);

    repository.failure = null;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();

    expect(find.text('Bonjour Maya'), findsOneWidget);
  });
}

Future<void> _pumpAppUntilFailure(
  WidgetTester tester,
  FakeSessionRepository repository,
) async {
  await _pumpApp(tester, repository);
  expect(find.text('Connexion au serveur impossible.'), findsOneWidget);
}
