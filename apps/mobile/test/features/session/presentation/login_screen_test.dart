import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/session/presentation/login_screen.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

import '../../../support/fake_session_repository.dart';

void main() {
  testWidgets('keeps the failure under the form', (tester) async {
    await tester.pumpWidget(
      BlocProvider<SessionBloc>(
        create: (_) => SessionBloc(
          FakeSessionRepository(
            failure: const AppFailure(ErrorCode.invalidCredentials),
          ),
        ),
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('fr'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const LoginScreen(),
        ),
      ),
    );

    await tester.enterText(find.byType(TextFormField).first, 'a@b.test');
    await tester.enterText(find.byType(TextFormField).last, 'secret');
    await tester.ensureVisible(find.byType(FilledButton));
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(find.text('E-mail ou mot de passe incorrect.'), findsOneWidget);
  });
}
