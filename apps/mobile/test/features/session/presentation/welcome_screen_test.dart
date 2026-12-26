import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/features/session/domain/session_repository.dart';
import 'package:irodori/features/session/domain/user.dart';
import 'package:material_ui/material_ui.dart';

import '../../../support/fake_repositories.dart';

/// No session, and a guest sign in that never answers.
final class _PendingSessionRepository implements SessionRepository {
  final Completer<User> _guest = Completer<User>();

  @override
  Stream<void> get expired => const Stream<void>.empty();

  @override
  Future<User?> restore() async => null;

  @override
  Future<User> playAsGuest(String displayName) => _guest.future;

  @override
  Future<User> register({
    required String email,
    required String password,
    String? displayName,
  }) => _guest.future;

  @override
  Future<User> login({required String email, required String password}) =>
      _guest.future;

  @override
  Future<User> rename(String displayName) => _guest.future;

  @override
  Future<void> deleteAccount() async {}

  @override
  Future<void> logout() async {}
}

Future<void> _pump(WidgetTester tester, {double textScale = 1}) async {
  tester.view.physicalSize = const Size(360, 640);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.localesTestValue = <Locale>[const Locale('fr')];
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(
    App(
      dependencies: AppDependencies(
        sessionRepository: _PendingSessionRepository(),
        catalogRepository: EmptyCatalogRepository(),
        roomsRepository: emptyRoomsRepository(),
        links: const Stream<Uri>.empty(),
        gameSessionFactory: (_, _) => throw StateError('not used'),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _play(WidgetTester tester, String name) async {
  await tester.enterText(find.byType(TextFormField), name);
  await tester.ensureVisible(find.text('Jouer en invité'));
  await tester.tap(find.text('Jouer en invité'));
  await tester.pump();
}

void main() {
  testWidgets('fits a small screen with text at 200%', (tester) async {
    await _pump(tester, textScale: 2);

    expect(tester.takeException(), isNull);
  });

  testWidgets('explains an invalid nickname', (tester) async {
    await _pump(tester);

    await _play(tester, '!');

    expect(
      find.text('1 à 24 lettres, chiffres, espaces, tirets ou soulignés'),
      findsOneWidget,
    );
  });

  testWidgets('blocks both actions while signing in', (tester) async {
    await _pump(tester);

    await _play(tester, 'Maya');

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    final account = tester.widget<TextButton>(find.byType(TextButton));
    expect(account.onPressed, isNull);
  });
}
