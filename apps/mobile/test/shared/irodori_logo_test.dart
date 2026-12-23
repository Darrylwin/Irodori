import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('has the requested size and announces the app', (tester) async {
    final semantics = tester.ensureSemantics();

    await tester.pumpWidget(
      const MaterialApp(
        locale: Locale('fr'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Center(child: IrodoriLogo(size: 48)),
      ),
    );

    expect(tester.getSize(find.byType(IrodoriLogo)), const Size.square(48));
    expect(find.bySemanticsLabel('Irodori'), findsOneWidget);
    semantics.dispose();
  });
}
