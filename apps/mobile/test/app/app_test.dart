import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/core/config/app_config.dart';

Future<void> _pumpApp(WidgetTester tester, Locale locale) async {
  tester.platformDispatcher.localeTestValue = locale;
  tester.platformDispatcher.localesTestValue = <Locale>[locale];
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(
    App(
      dependencies: AppDependencies(
        config: AppConfig.parse('http://localhost:3000'),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows the startup screen in French', (tester) async {
    await _pumpApp(tester, const Locale('fr'));
    expect(find.text('Irodori'), findsOneWidget);
    expect(
      find.text('Coloriage collaboratif par numéros, en temps réel'),
      findsOneWidget,
    );
  });

  testWidgets('shows the startup screen in English', (tester) async {
    await _pumpApp(tester, const Locale('en'));
    expect(
      find.text('Collaborative color by numbers in real time'),
      findsOneWidget,
    );
  });
}
